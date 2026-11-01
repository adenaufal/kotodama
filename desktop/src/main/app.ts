// The main-process controller. Owns the in-memory state (posts, queue, open
// conversations, readings, drafts), persists it through Stores, reacts to the
// x.com views (XHost) and runs the AI pipeline. Every KotoApi method the
// renderer calls lands on a method here (see ipc.ts).

import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { app, dialog, shell, type BrowserWindow } from 'electron';
import { scanSlop, detectLang, toMarks } from '@shared/antislop';
import { voiceFromTemplate } from '@shared/defaults';
import { agoLong, plural } from '@shared/format';
import type {
  AppSnapshot,
  DeskOpenResult,
  InsertResult,
  KotoEvent,
  NewVoice,
  SentQuery,
  SentSummary,
  SettingsPatch,
  Toast,
  TrySampleResult,
  ViewId,
  Rect,
  VoiceLearning,
} from '@shared/ipc';
import { EVENT_CHANNEL } from '@shared/ipc';
import { PROVIDERS, defaultModels } from '@shared/models';
import { PICK_SCORE, SOURCE_LABELS } from '@shared/queue';
import type {
  Column,
  Conversation,
  DraftRequest,
  DraftSet,
  DraftSlopReport,
  KeyStatus,
  Post,
  Provider,
  QueueItem,
  Reading,
  ReadingNote,
  SentEntry,
  Settings,
  SlopMark,
  SourceRef,
  Voice,
  XAccount,
  XSession,
} from '@shared/types';
import * as ai from './ai';
import { AiError, type AiConfig } from './ai';
import { seedDemo } from './demo';
import { logError, setDiagnostics } from './log';
import { rankPosts } from './queue/rank';
import { Secrets } from './secrets';
import { Stores, deepMerge } from './store';
import { XHost } from './x';

const MAX_POSTS_IN_MEMORY = 3000;
const MAX_QUEUE = 200;
/** How long Desk waits for X's post page before reading with what it has. */
const THREAD_WAIT_MS = 4500;

export interface KotoAppOptions {
  window: BrowserWindow;
  userData: string;
  demo: false | 'seeded' | 'fresh';
  preloadX: string;
  version: string;
}

export class KotoApp {
  private readonly stores: Stores;
  private readonly secrets: Secrets;
  private readonly x: XHost;
  private readonly window: BrowserWindow;
  private readonly demo: KotoAppOptions['demo'];

  private posts = new Map<string, Post>();
  private queue: QueueItem[] = [];
  private conversations = new Map<string, Conversation>();
  private readings = new Map<string, Reading>();
  private drafts = new Map<string, DraftSet>();
  private draftAborts = new Map<string, AbortController>();
  private readingAborts = new Map<string, AbortController>();
  private threadWaits = new Map<string, NodeJS.Timeout>();
  private openedAt = new Map<string, string>();
  private insertFor: { postId: string; posted: boolean } | null = null;
  private learning: VoiceLearning = { state: 'idle' };
  private learningColumnId: string | null = null;
  private learnedPosts = new Map<string, Post>();
  private learnTimer: NodeJS.Timeout | null = null;
  private rankTimer: NodeJS.Timeout | null = null;
  private statusTimer: NodeJS.Timeout | null = null;
  private status: string | null = null;
  private session: XSession = { status: 'unknown' };

  constructor(private readonly options: KotoAppOptions) {
    this.window = options.window;
    this.demo = options.demo;
    this.stores = new Stores(options.userData);
    this.secrets = new Secrets(`${options.userData}/secrets.json`);
    if (this.demo) seedDemo(this.stores, this.demo);

    const doc = this.stores.posts.get();
    for (const p of doc.posts) this.posts.set(p.id, p);
    this.queue = doc.queue;
    const desk = this.stores.desk.get();
    for (const r of desk.readings) this.readings.set(r.postId, r);
    for (const d of desk.drafts) this.drafts.set(d.postId, d);

    this.x = new XHost({
      window: this.window,
      preloadPath: options.preloadX,
      demo: !!this.demo,
      events: {
        posts: (posts, source) => this.onPosts(posts, source),
        conversation: (c) => this.onConversation(c),
        session: (s) => this.onSession(s),
        views: (views) => this.emit({ type: 'views', views }),
        replyPosted: (e) => this.onReplyPosted(e.inReplyTo, e.reply),
        openPost: (postId) => this.onOpenPostFromDeck(postId),
        insert: (e) => this.emit({ type: 'insert', ...e }),
      },
    });
  }

  async start(): Promise<void> {
    setDiagnostics(this.settings().privacy.diagnostics);
    this.x.setZoom(xZoom(this.settings()));
    this.ensureVoices();
    await this.x.init();
    this.session = this.x.getSession();
    if (this.session.status === 'signed-in') this.x.syncColumns(this.settings().columns);
    this.rerank();
    this.updateIdleStatus();
  }

  dispose(): void {
    for (const ac of [...this.draftAborts.values(), ...this.readingAborts.values()]) ac.abort();
    this.stores.savePosts(this.posts, this.queue);
    this.stores.saveDesk(this.readings, this.drafts);
    this.stores.flush();
    this.secrets.flush();
    this.x.dispose();
  }

  // ------------------------------------------------------------ plumbing

  private emit(event: KotoEvent): void {
    if (!this.window.isDestroyed()) this.window.webContents.send(EVENT_CHANNEL, event);
  }

  private toast(kind: Toast['kind'], text: string, action?: Toast['action']): void {
    this.emit({ type: 'toast', toast: { id: randomUUID(), kind, text, action } });
  }

  private settings(): Settings {
    return this.stores.settings.get();
  }

  private viewer(): XAccount | undefined {
    return this.session.status === 'signed-in' ? this.session.account : undefined;
  }

  private keys(): Record<Provider, KeyStatus> {
    const keys = this.secrets.all();
    if (this.demo) {
      const p = this.settings().ai.provider;
      keys[p] = { provider: p, configured: true, last4: 'demo', ok: true };
    }
    return keys;
  }

  private aiConfig(signal?: AbortSignal): AiConfig | null {
    const s = this.settings().ai;
    const base = {
      provider: s.provider,
      writingModel: s.writingModel,
      readingModel: s.readingModel,
      antiSlop: s.antiSlop,
      signal,
      onRequest: () => this.countRequest(),
    };
    if (this.demo) return { ...base, apiKey: 'demo', demo: true };
    const apiKey = this.secrets.get(s.provider);
    return apiKey ? { ...base, apiKey } : null;
  }

  private countRequest(): void {
    const month = new Date().toISOString().slice(0, 7);
    const next = this.stores.settings.update((s) => ({
      ...s,
      usage: { month, requests: s.usage.month === month ? s.usage.requests + 1 : 1 },
    }));
    this.emit({ type: 'settings', settings: next });
  }

  /** Remember a key failure so Desk can show the "Open AI settings" banner. */
  private noteAiError(error: unknown): { message: string; kind: AiError['kind'] } {
    const kind = error instanceof AiError ? error.kind : 'other';
    const message = error instanceof Error ? error.message : String(error);
    logError('ai', error);
    if (kind === 'key') {
      this.secrets.mark(this.settings().ai.provider, false, message);
      this.emit({ type: 'keys', keys: this.keys() });
    }
    return { message, kind };
  }

  private noteAiSuccess(): void {
    const p = this.settings().ai.provider;
    const status = this.secrets.status(p);
    if (status.configured && status.ok !== true) {
      this.secrets.mark(p, true);
      this.emit({ type: 'keys', keys: this.keys() });
    }
  }

  // ------------------------------------------------------------ snapshot

  getSnapshot(): AppSnapshot {
    return {
      version: this.options.version,
      demo: !!this.demo,
      settings: this.settings(),
      session: this.session,
      keys: this.keys(),
      voices: this.stores.voices.get(),
      queue: this.queue,
      posts: this.queuePosts(),
      views: this.x.getViews(),
      status: this.status,
    };
  }

  private queuePosts(): Record<string, Post> {
    const out: Record<string, Post> = {};
    for (const q of this.queue) {
      const p = this.posts.get(q.postId);
      if (p) out[p.id] = p;
    }
    return out;
  }

  // ------------------------------------------------------------ settings

  updateSettings(patch: SettingsPatch): Settings {
    const before = this.settings();
    let next = deepMerge(before, patch) as Settings;
    // A new provider gets that provider's default models unless the patch picked some.
    if (patch.ai?.provider && patch.ai.provider !== before.ai.provider) {
      const models = defaultModels(next.ai.provider);
      const ids = (list: { id: string }[]) => list.map((m) => m.id);
      if (!ids(PROVIDERS[next.ai.provider].writing).includes(next.ai.writingModel)) next.ai.writingModel = models.writing;
      if (!ids(PROVIDERS[next.ai.provider].reading).includes(next.ai.readingModel)) next.ai.readingModel = models.reading;
    }
    next = this.stores.settings.set(next);
    this.emit({ type: 'settings', settings: next });
    if (patch.ai?.provider) this.emit({ type: 'keys', keys: this.keys() });
    if (patch.columns) this.syncColumns();
    if (patch.queue || patch.columns) this.scheduleRerank(0);
    if (patch.general?.startWithWindows !== undefined) this.setStartWithWindows(next.general.startWithWindows);
    if (patch.privacy?.keepHistory === false) this.emit({ type: 'sent-changed' });
    if (patch.privacy?.diagnostics !== undefined) setDiagnostics(next.privacy.diagnostics);
    if (patch.general?.density) this.x.setZoom(xZoom(next));
    return next;
  }

  private syncColumns(): void {
    if (this.session.status === 'signed-in') this.x.syncColumns(this.settings().columns);
  }

  // ------------------------------------------------------------ keys

  setKey(provider: Provider, key: string): KeyStatus {
    const status = this.secrets.set(provider, key);
    this.emit({ type: 'keys', keys: this.keys() });
    return status;
  }

  async testKey(provider: Provider, model?: string): Promise<KeyStatus> {
    const s = this.settings().ai;
    const apiKey = this.demo ? 'demo' : this.secrets.get(provider);
    if (!apiKey) return { provider, configured: false, ok: false, error: 'Add a key first.' };
    const models = provider === s.provider ? { writingModel: s.writingModel, readingModel: s.readingModel } : (() => {
      const m = defaultModels(provider);
      return { writingModel: m.writing, readingModel: m.reading };
    })();
    const result = await ai.testKey(
      { provider, apiKey, ...models, antiSlop: s.antiSlop, demo: !!this.demo, onRequest: () => this.countRequest() },
      model ?? models.writingModel,
    );
    if (this.demo) return { provider, configured: true, last4: 'demo', ok: true, checkedAt: new Date().toISOString() };
    const status = this.secrets.mark(provider, result.ok, result.ok ? undefined : result.error);
    this.emit({ type: 'keys', keys: this.keys() });
    return status;
  }

  clearKey(provider: Provider): KeyStatus {
    const status = this.secrets.clear(provider);
    this.emit({ type: 'keys', keys: this.keys() });
    return status;
  }

  // ------------------------------------------------------------ x.com

  startLogin(): Promise<void> {
    return this.x.startLogin();
  }

  async signOut(): Promise<void> {
    await this.x.signOut();
    this.session = this.x.getSession();
    this.emit({ type: 'session', session: this.session });
    this.updateIdleStatus();
  }

  async refreshSession(): Promise<XSession> {
    this.onSession(await this.x.refreshSession());
    return this.session;
  }

  placeView(id: ViewId, rect: Rect | null): void {
    this.x.place(id, rect);
  }

  snapshotView(id: ViewId): Promise<string | null> {
    return this.x.snapshot(id);
  }

  private onSession(next: XSession): void {
    const was = this.session.status;
    this.session = next;
    this.emit({ type: 'session', session: next });
    if (next.status === 'signed-in' && was !== 'signed-in') {
      this.syncColumns();
      this.scheduleRerank(0);
    }
    if (next.status === 'expired' && was === 'signed-in') {
      this.toast('warn', 'Your x.com session ended. Sign in to X again to keep reading.');
    }
    this.updateIdleStatus();
  }

  private updateIdleStatus(): void {
    if (this.session.status === 'expired') this.setStatus('Paused until you sign in to X again', 0);
    else if (this.session.status === 'signed-out') this.setStatus('Sign in to X to start reading', 0);
    else if (this.status?.startsWith('Paused') || this.status?.startsWith('Sign in')) this.setStatus(null, 0);
  }

  /** The line under the queue tabs. `ttl` 0 keeps it until replaced. */
  private setStatus(text: string | null, ttlMs: number): void {
    if (this.statusTimer) clearTimeout(this.statusTimer);
    this.statusTimer = null;
    this.status = text;
    this.emit({ type: 'status', text });
    if (text && ttlMs > 0) {
      this.statusTimer = setTimeout(() => {
        this.status = null;
        this.emit({ type: 'status', text: null });
        this.updateIdleStatus();
      }, ttlMs);
    }
  }

  // ------------------------------------------------------------ capture

  private onPosts(incoming: Post[], source: SourceRef): void {
    let fresh = 0;
    for (const p of incoming) {
      if (!this.posts.has(p.id)) fresh++;
      this.mergePost(p, source);
    }
    this.trimPosts();
    if (this.learningColumnId && source.columnId === this.learningColumnId) this.collectOwnPosts(incoming);
    if (source.kind !== 'post' && fresh > 0) {
      const column = this.settings().columns.find((c) => c.id === source.columnId);
      if (!column?.paused) {
        const where = column?.title ?? SOURCE_LABELS[source.kind];
        this.setStatus(`Read ${plural(fresh, 'new post')} from ${where}`, 6000);
      }
    }
    this.scheduleRerank();
  }

  private mergePost(p: Post, source: SourceRef): Post {
    const old = this.posts.get(p.id);
    const sources = [...(old?.sources ?? [])];
    for (const s of [...p.sources, source]) {
      if (!sources.some((o) => o.kind === s.kind && o.columnId === s.columnId)) sources.push(s);
    }
    const merged: Post = old
      ? { ...old, ...p, author: { ...old.author, ...p.author }, capturedAt: old.capturedAt, sources }
      : { ...p, sources };
    this.posts.set(p.id, merged);
    if (p.quoted && !this.posts.has(p.quoted.id)) this.posts.set(p.quoted.id, { ...p.quoted, sources: [] });
    return merged;
  }

  private trimPosts(): void {
    if (this.posts.size <= MAX_POSTS_IN_MEMORY) return;
    const keep = new Set([...this.queue.map((q) => q.postId), ...this.conversations.keys()]);
    const sorted = [...this.posts.values()].sort((a, b) => Date.parse(a.capturedAt) - Date.parse(b.capturedAt));
    for (const p of sorted) {
      if (this.posts.size <= MAX_POSTS_IN_MEMORY * 0.9) break;
      if (!keep.has(p.id)) this.posts.delete(p.id);
    }
  }

  private scheduleRerank(delay = 300): void {
    if (this.rankTimer) clearTimeout(this.rankTimer);
    this.rankTimer = setTimeout(() => {
      this.rankTimer = null;
      this.rerank();
    }, delay);
  }

  private rerank(): void {
    const s = this.settings();
    const viewer = this.viewer();
    const ranked = rankPosts(this.posts.values(), {
      rules: s.queue,
      viewer: viewer ? { id: viewer.id, handle: viewer.handle } : undefined,
      now: Date.now(),
      previous: new Map(this.queue.map((q) => [q.postId, q])),
      pausedColumns: new Set(s.columns.filter((c) => c.paused).map((c) => c.id)),
    });
    const live = ranked.filter((q) => q.state === 'new' || q.state === 'open').slice(0, MAX_QUEUE);
    const done = ranked.filter((q) => q.state === 'skipped' || q.state === 'replied').slice(0, MAX_QUEUE);
    this.queue = [...live, ...done];
    this.emit({ type: 'queue', queue: this.queue, posts: this.queuePosts() });
    this.x.setPicked(live.filter((q) => q.score >= PICK_SCORE).map((q) => q.postId));
    this.stores.savePosts(this.posts, this.queue);
  }

  private setQueueState(postId: string, state: QueueItem['state']): void {
    let changed = false;
    this.queue = this.queue.map((q) => {
      if (q.postId !== postId || q.state === state) return q;
      changed = true;
      return { ...q, state };
    });
    if (changed) {
      this.emit({ type: 'queue', queue: this.queue, posts: this.queuePosts() });
      this.stores.savePosts(this.posts, this.queue);
      if (state === 'skipped' || state === 'replied') this.scheduleRerank(0);
    }
  }

  // ------------------------------------------------------------ Desk

  async openPost(postId: string): Promise<DeskOpenResult> {
    const post = this.findPost(postId);
    if (!post) throw new Error("That post isn't loaded any more. Open it again from Deck.");
    if (this.queue.some((q) => q.postId === postId && q.state === 'new')) this.setQueueState(postId, 'open');
    if (!this.openedAt.has(postId)) this.openedAt.set(postId, new Date().toISOString());

    let conversation = this.conversations.get(postId);
    if (!conversation) {
      conversation = { focal: post, ancestors: this.ancestorsFromCache(post), authorThread: [], complete: false };
      this.conversations.set(postId, conversation);
    }
    if (!conversation.complete) {
      void this.x.openPost(post);
      const reading = this.readings.get(postId);
      if (!reading || reading.status === 'failed') {
        if (!this.threadWaits.has(postId)) {
          this.threadWaits.set(postId, setTimeout(() => {
            this.threadWaits.delete(postId);
            void this.startReading(postId);
          }, THREAD_WAIT_MS));
        }
        // Show "reading" straight away; the model call waits for the thread.
        if (!reading) this.setReading({ postId, status: 'reading', notes: [], imagesRead: 0, imageStatus: 'none', at: new Date().toISOString() });
      }
    } else if (!this.readings.has(postId)) {
      void this.startReading(postId);
    }
    return { conversation, reading: this.readings.get(postId), drafts: this.drafts.get(postId) };
  }

  private findPost(postId: string): Post | undefined {
    const known = this.posts.get(postId);
    if (known) return known;
    const fromSent = this.stores.sent.get().find((e) => e.target.id === postId)?.target;
    if (fromSent) this.posts.set(postId, fromSent);
    return fromSent;
  }

  private ancestorsFromCache(post: Post): Post[] {
    const chain: Post[] = [];
    let cursor = post.inReplyTo?.id;
    while (cursor && chain.length < 10) {
      const parent = this.posts.get(cursor);
      if (!parent) break;
      chain.unshift(parent);
      cursor = parent.inReplyTo?.id;
    }
    return chain;
  }

  private onConversation(conversation: Conversation): void {
    const id = conversation.focal.id;
    for (const p of [conversation.focal, ...conversation.ancestors, ...conversation.authorThread]) {
      this.mergePost(p, { kind: 'post' });
    }
    // Keep the richer copy of the focal post (sources, capturedAt) from the queue.
    const focal = this.posts.get(id) ?? conversation.focal;
    const merged: Conversation = { ...conversation, focal };
    this.conversations.set(id, merged);
    this.emit({ type: 'conversation', conversation: merged });
    const wait = this.threadWaits.get(id);
    if (wait) {
      clearTimeout(wait);
      this.threadWaits.delete(id);
      void this.startReading(id);
    }
  }

  private setReading(reading: Reading): void {
    this.readings.set(reading.postId, reading);
    this.emit({ type: 'reading', reading });
  }

  async retryReading(postId: string): Promise<void> {
    await this.startReading(postId, true);
  }

  private async startReading(postId: string, force = false): Promise<void> {
    const existing = this.readings.get(postId);
    if (!force && existing?.status === 'done') return;
    if (this.readingAborts.has(postId)) {
      if (!force) return;
      this.readingAborts.get(postId)!.abort();
    }
    const conversation = this.conversations.get(postId);
    if (!conversation) return;
    const started = new Date().toISOString();
    const base: Reading = { postId, status: 'reading', notes: [], imagesRead: 0, imageStatus: 'none', at: started };
    const ac = new AbortController();
    const config = this.aiConfig(ac.signal);
    if (!config) {
      this.setReading({ ...base, status: 'failed', error: 'Add an AI key in Settings to read posts.', at: started });
      return;
    }
    this.setReading(base);
    this.readingAborts.set(postId, ac);
    try {
      const result = await ai.readConversation(config, conversation, this.viewer());
      this.setReading({ ...base, ...result, status: 'done', notes: [...result.notes, timingNote(conversation.focal)], at: new Date().toISOString() });
      this.noteAiSuccess();
    } catch (error) {
      if (ac.signal.aborted) return;
      const { message } = this.noteAiError(error);
      this.setReading({ ...base, status: 'failed', error: message, notes: [timingNote(conversation.focal)], at: new Date().toISOString() });
    } finally {
      if (this.readingAborts.get(postId) === ac) this.readingAborts.delete(postId);
      this.stores.saveDesk(this.readings, this.drafts);
    }
  }

  /** Drafts wait for an in-flight reading, so they can use it. */
  private async waitForReading(postId: string, timeoutMs: number, signal: AbortSignal): Promise<void> {
    const end = Date.now() + timeoutMs;
    while (Date.now() < end && !signal.aborted) {
      const r = this.readings.get(postId);
      if (!r || r.status !== 'reading') return;
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
  }

  private voiceFor(id?: string): Voice {
    const voices = this.stores.voices.get();
    return voices.find((v) => v.id === id) ?? voices.find((v) => v.isDefault) ?? voices[0] ?? voiceFromTemplate('builder', 'builder');
  }

  private setDrafts(set: DraftSet): void {
    this.drafts.set(set.postId, set);
    this.emit({ type: 'drafts', drafts: set });
  }

  async draft(request: DraftRequest): Promise<void> {
    const { postId } = request;
    this.draftAborts.get(postId)?.abort();
    const ac = new AbortController();
    this.draftAborts.set(postId, ac);
    const requestId = randomUUID();
    const at = new Date().toISOString();
    this.setDrafts({ postId, requestId, status: 'drafting', drafts: [], index: 0, request, at });

    const config = this.aiConfig(ac.signal);
    if (!config) {
      this.setDrafts({ postId, requestId, status: 'failed', drafts: [], index: 0, request, at, errorKind: 'key', error: 'Add an AI key in Settings to draft replies.' });
      return;
    }
    try {
      await this.waitForReading(postId, 20000, ac.signal);
      const conversation = this.conversations.get(postId);
      if (!conversation) throw new Error('Open the post again, then draft.');
      const voice = this.voiceFor(request.voiceId);
      const { drafts, model } = await ai.draftReplies(config, {
        conversation,
        reading: this.readings.get(postId),
        request,
        voice,
        viewer: this.viewer(),
      });
      if (this.drafts.get(postId)?.requestId !== requestId) return;
      this.setDrafts({ postId, requestId, status: 'done', drafts, index: 0, request, at: new Date().toISOString(), model });
      this.noteAiSuccess();
      this.bumpVoice(voice.id);
      if (drafts[0]) this.upsertSent(postId, { status: 'drafted', reply: drafts[0].text, voiceId: voice.id, voiceName: voice.name });
    } catch (error) {
      if (this.drafts.get(postId)?.requestId !== requestId) return;
      if (ac.signal.aborted) {
        this.setDrafts({ ...this.drafts.get(postId)!, status: 'stopped' });
        return;
      }
      const { message, kind } = this.noteAiError(error);
      this.setDrafts({ postId, requestId, status: 'failed', drafts: [], index: 0, request, at, error: message, errorKind: kind });
    } finally {
      if (this.draftAborts.get(postId) === ac) this.draftAborts.delete(postId);
      this.stores.saveDesk(this.readings, this.drafts);
    }
  }

  stopDraft(postId: string): void {
    this.draftAborts.get(postId)?.abort();
  }

  async rewriteDraft(postId: string, index: number): Promise<void> {
    const set = this.drafts.get(postId);
    const conversation = this.conversations.get(postId);
    if (!set || !conversation || !set.drafts[index]) return;
    const ac = new AbortController();
    this.draftAborts.get(postId)?.abort();
    this.draftAborts.set(postId, ac);
    const config = this.aiConfig(ac.signal);
    if (!config) return;
    this.setDrafts({ ...set, status: 'drafting', index });
    try {
      const draft = await ai.redraftOne(config, {
        conversation,
        reading: this.readings.get(postId),
        request: set.request,
        voice: this.voiceFor(set.request.voiceId),
        viewer: this.viewer(),
        avoid: set.drafts.map((d) => d.text),
      });
      const current = this.drafts.get(postId) ?? set;
      const drafts = current.drafts.map((d, i) => (i === index ? draft : d));
      this.setDrafts({ ...current, drafts, index, status: 'done', at: new Date().toISOString() });
      this.noteAiSuccess();
    } catch (error) {
      const current = this.drafts.get(postId) ?? set;
      if (ac.signal.aborted) {
        this.setDrafts({ ...current, status: 'done' });
        return;
      }
      const { message, kind } = this.noteAiError(error);
      this.setDrafts({ ...current, status: 'done', error: message, errorKind: kind });
      this.toast('error', `Couldn't rewrite that draft. ${message}`);
    } finally {
      if (this.draftAborts.get(postId) === ac) this.draftAborts.delete(postId);
      this.stores.saveDesk(this.readings, this.drafts);
    }
  }

  pickDraft(postId: string, index: number): void {
    const set = this.drafts.get(postId);
    if (!set || index < 0 || index >= set.drafts.length) return;
    this.setDrafts({ ...set, index });
  }

  editDraft(postId: string, index: number, text: string): DraftSlopReport {
    const set = this.drafts.get(postId);
    const draft = set?.drafts[index];
    if (!set || !draft) return { checked: false, rewritten: false, fixed: [], remaining: [] };
    const remaining = this.checkSlop(text, set.request.voiceId);
    const slop: DraftSlopReport = { ...draft.slop, checked: this.settings().ai.antiSlop !== 'off', remaining };
    const drafts = set.drafts.map((d, i) => (i === index ? { ...d, text, slop } : d));
    this.drafts.set(postId, { ...set, drafts });
    this.stores.saveDesk(this.readings, this.drafts);
    return slop;
  }

  checkSlop(text: string, voiceId?: string): SlopMark[] {
    const level = this.settings().ai.antiSlop;
    if (level === 'off') return [];
    const voice = this.voiceFor(voiceId);
    return toMarks(scanSlop(text, { lang: detectLang(text), level, neverSay: voice.neverSay }));
  }

  async insert(postId: string, text: string): Promise<InsertResult> {
    const post = this.findPost(postId);
    if (!post) return { ok: false, error: "That post isn't loaded any more." };
    if (this.session.status !== 'signed-in') return { ok: false, error: 'Sign in to X first. Kotodama opens X’s own reply box, so it needs your session.' };
    this.insertFor = { postId, posted: false };
    const result = await this.x.insert(post, text);
    if (result.ok) {
      const set = this.drafts.get(postId);
      const voice = set ? this.voiceFor(set.request.voiceId) : undefined;
      this.upsertSent(postId, { status: 'inserted', reply: text, insertedAt: new Date().toISOString(), voiceId: voice?.id, voiceName: voice?.name });
    }
    return result;
  }

  closeInsert(): void {
    this.x.closeInsert();
    this.insertFor = null;
  }

  async openOnX(postId: string): Promise<void> {
    const post = this.findPost(postId);
    if (post) await shell.openExternal(post.url);
  }

  skip(postId: string): void {
    this.setQueueState(postId, 'skipped');
  }

  private onReplyPosted(inReplyTo: string, reply: Post): void {
    const known = this.posts.has(inReplyTo) || this.stores.sent.get().some((e) => e.target.id === inReplyTo);
    if (!known) return;
    this.upsertSent(inReplyTo, {
      status: 'posted',
      reply: reply.text,
      replyId: reply.id,
      replyUrl: reply.url,
      postedAt: new Date().toISOString(),
    });
    this.setQueueState(inReplyTo, 'replied');
    if (this.insertFor?.postId === inReplyTo) this.insertFor.posted = true;
    this.emit({ type: 'insert', postId: inReplyTo, state: 'posted', replyUrl: reply.url });
    this.toast('ok', 'Posted on X. Moved to Sent.', { label: 'View', view: 'sent' });
  }

  private onOpenPostFromDeck(postId: string): void {
    if (!this.findPost(postId)) return;
    this.emit({ type: 'navigate', view: 'desk' });
    this.emit({ type: 'open-post', postId });
  }

  // ------------------------------------------------------------ Sent

  private upsertSent(postId: string, patch: Partial<SentEntry> & Pick<SentEntry, 'status' | 'reply'>): void {
    if (!this.settings().privacy.keepHistory) return;
    const post = this.findPost(postId);
    if (!post) return;
    const order = { drafted: 0, inserted: 1, posted: 2 } as const;
    this.stores.addSent((all) => {
      const i = all.findIndex((e) => e.target.id === postId);
      if (i >= 0) {
        const current = all[i];
        // A later step never goes back: posted stays posted, even if a new draft is made.
        const status = order[patch.status] >= order[current.status] ? patch.status : current.status;
        const reply = status === current.status && current.status === 'posted' ? current.reply : patch.reply;
        const entry: SentEntry = { ...current, ...patch, status, reply, target: post };
        return [entry, ...all.slice(0, i), ...all.slice(i + 1)];
      }
      const entry: SentEntry = {
        id: randomUUID(),
        target: post,
        ancestors: this.conversations.get(postId)?.ancestors ?? [],
        openedAt: this.openedAt.get(postId) ?? new Date().toISOString(),
        ...patch,
      };
      return [entry, ...all];
    });
    this.emit({ type: 'sent-changed' });
  }

  listSent(query: SentQuery): SentEntry[] {
    const q = query.search?.trim().toLowerCase();
    return this.stores.sent.get().filter((e) => {
      if (query.filter === 'posted' && e.status !== 'posted') return false;
      if (query.filter === 'not-posted' && e.status === 'posted') return false;
      if (!q) return true;
      return [e.reply, e.target.text, e.target.author.name, e.target.author.handle].some((s) => s.toLowerCase().includes(q));
    });
  }

  sentSummary(): SentSummary {
    const weekAgo = Date.now() - 7 * 864e5;
    const all = this.stores.sent.get();
    const posted = all.filter((e) => e.status === 'posted' && Date.parse(e.postedAt ?? '') >= weekAgo);
    const unused = all.filter((e) => e.status !== 'posted' && Date.parse(e.insertedAt ?? e.openedAt) >= weekAgo);
    const spans = posted
      .map((e) => Date.parse(e.postedAt!) - Date.parse(e.openedAt))
      .filter((n) => Number.isFinite(n) && n >= 0)
      .sort((a, b) => a - b);
    const median = spans.length ? spans[Math.floor(spans.length / 2)] : undefined;
    return { posted: posted.length, unused: unused.length, medianOpenToPostMs: median };
  }

  removeSent(id: string): void {
    this.stores.addSent((all) => all.filter((e) => e.id !== id));
    this.emit({ type: 'sent-changed' });
  }

  clearSent(): void {
    this.stores.sent.set([]);
    this.stores.sent.flush();
    this.emit({ type: 'sent-changed' });
  }

  // ------------------------------------------------------------ columns

  private setColumns(columns: Column[]): Column[] {
    this.updateSettings({ columns });
    return this.settings().columns;
  }

  addColumn(column: Omit<Column, 'id' | 'paused'>): Column[] {
    const id = `${column.kind}-${randomUUID().slice(0, 8)}`;
    return this.setColumns([...this.settings().columns, { ...column, id, paused: false }]);
  }

  removeColumn(id: string): Column[] {
    if (id === this.learningColumnId) this.stopLearning();
    return this.setColumns(this.settings().columns.filter((c) => c.id !== id));
  }

  moveColumn(id: string, dir: -1 | 1): Column[] {
    const cols = [...this.settings().columns];
    const i = cols.findIndex((c) => c.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= cols.length) return cols;
    [cols[i], cols[j]] = [cols[j], cols[i]];
    return this.setColumns(cols);
  }

  refreshColumn(id: string): void {
    this.x.refreshColumn(id);
  }

  setColumnPaused(id: string, paused: boolean): Column[] {
    return this.setColumns(this.settings().columns.map((c) => (c.id === id ? { ...c, paused } : c)));
  }

  // ------------------------------------------------------------ voices

  private ensureVoices(): void {
    if (this.stores.voices.get().length) return;
    const now = new Date().toISOString();
    this.stores.voices.set([{ ...voiceFromTemplate('builder', randomUUID(), now), isDefault: true }]);
  }

  private bumpVoice(id: string): void {
    const voices = this.stores.voices.update((all) => all.map((v) => (v.id === id ? { ...v, uses: v.uses + 1 } : v)));
    this.emit({ type: 'voices', voices });
  }

  saveVoice(input: NewVoice): Voice[] {
    const now = new Date().toISOString();
    const voices = this.stores.voices.update((all) => {
      const existing = input.id ? all.find((v) => v.id === input.id) : undefined;
      if (existing) return all.map((v) => (v.id === existing.id ? { ...existing, ...input, id: existing.id, updatedAt: now } : v));
      const voice: Voice = { ...input, id: randomUUID(), isDefault: all.length === 0, uses: 0, createdAt: now, updatedAt: now };
      return [...all, voice];
    });
    this.emit({ type: 'voices', voices });
    return voices;
  }

  removeVoice(id: string): Voice[] {
    const voices = this.stores.voices.update((all) => {
      const rest = all.filter((v) => v.id !== id);
      if (rest.length && !rest.some((v) => v.isDefault)) rest[0] = { ...rest[0], isDefault: true };
      return rest;
    });
    this.emit({ type: 'voices', voices });
    return voices;
  }

  setDefaultVoice(id: string): Voice[] {
    const voices = this.stores.voices.update((all) => all.map((v) => ({ ...v, isDefault: v.id === id })));
    this.emit({ type: 'voices', voices });
    return voices;
  }

  async trySample(voice: NewVoice, sample: string): Promise<TrySampleResult> {
    const config = this.aiConfig();
    if (!config) throw new Error('Add an AI key in Settings to draft a sample.');
    try {
      const result = await ai.trySample(config, voice, sample);
      this.noteAiSuccess();
      return result;
    } catch (error) {
      throw new Error(this.noteAiError(error).message);
    }
  }

  async learn(): Promise<void> {
    const account = this.viewer();
    if (!account) throw new Error('Sign in to X first, so Kotodama can open your profile.');
    let column = this.settings().columns.find((c) => c.kind === 'profile' && c.param?.toLowerCase() === account.handle.toLowerCase());
    if (!column) {
      const cols = this.addColumn({ kind: 'profile', title: 'Your profile', param: account.handle });
      column = cols[cols.length - 1];
    } else {
      this.x.refreshColumn(column.id);
    }
    this.learningColumnId = column.id;
    this.learnedPosts.clear();
    for (const p of this.posts.values()) if (this.isOwnPost(p, account)) this.learnedPosts.set(p.id, p);
    this.setLearning({ state: 'waiting' });
    if (this.learnedPosts.size >= 5) this.scheduleProposal(400);
  }

  stopLearning(): void {
    this.learningColumnId = null;
    if (this.learnTimer) clearTimeout(this.learnTimer);
    this.learnTimer = null;
    this.setLearning({ state: 'idle' });
  }

  private isOwnPost(p: Post, account: XAccount): boolean {
    return !p.repostedBy && (p.author.id === account.id || p.author.handle.toLowerCase() === account.handle.toLowerCase());
  }

  private collectOwnPosts(posts: Post[]): void {
    const account = this.viewer();
    if (!account || this.learning.state === 'proposed') return;
    for (const p of posts) if (this.isOwnPost(p, account)) this.learnedPosts.set(p.id, p);
    this.setLearning({ state: 'reading', count: this.learnedPosts.size });
    if (this.learnedPosts.size >= 5) this.scheduleProposal(2500);
  }

  private scheduleProposal(delay: number): void {
    if (this.learnTimer) clearTimeout(this.learnTimer);
    this.learnTimer = setTimeout(() => void this.propose(), delay);
  }

  private async propose(): Promise<void> {
    this.learnTimer = null;
    const account = this.viewer();
    const config = this.aiConfig();
    if (!account || !config) {
      this.setLearning({ state: 'failed', error: config ? 'Sign in to X first.' : 'Add an AI key in Settings first.' });
      return;
    }
    const posts = [...this.learnedPosts.values()].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)).slice(0, 40);
    this.setLearning({ state: 'reading', count: posts.length });
    try {
      const proposal = await ai.proposeVoice(config, posts, account);
      this.noteAiSuccess();
      this.setLearning({ state: 'proposed', proposal });
    } catch (error) {
      this.setLearning({ state: 'failed', error: this.noteAiError(error).message });
    }
  }

  private setLearning(learning: VoiceLearning): void {
    this.learning = learning;
    this.emit({ type: 'voice-learning', learning });
  }

  // ------------------------------------------------------------ app

  async openExternal(url: string): Promise<void> {
    if (/^https?:\/\//i.test(url)) await shell.openExternal(url);
  }

  async exportData(): Promise<string | null> {
    const { canceled, filePath } = await dialog.showSaveDialog(this.window, {
      title: 'Export Kotodama data',
      defaultPath: `kotodama-export-${new Date().toISOString().slice(0, 10)}.json`,
      filters: [{ name: 'JSON', extensions: ['json'] }],
    });
    if (canceled || !filePath) return null;
    const data = {
      exportedAt: new Date().toISOString(),
      app: { name: 'Kotodama', version: this.options.version },
      note: 'API keys are not included.',
      settings: this.settings(),
      voices: this.stores.voices.get(),
      sent: this.stores.sent.get(),
    };
    writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
    return filePath;
  }

  setStartWithWindows(on: boolean): boolean {
    if (!this.demo && app.isPackaged) app.setLoginItemSettings({ openAtLogin: on });
    return on;
  }
}

/** Kotodama's "Timing" margin note, worked out locally from X's own numbers. */
export function timingNote(post: Post, now: number = Date.now()): ReadingNote {
  const replies = post.metrics.replies;
  const hours = (now - Date.parse(post.createdAt)) / 3.6e6;
  let tail: string;
  if (replies >= 150) tail = 'Crowded. A specific reply stands out more than a quick one.';
  else if (hours <= 3 && replies < 40) tail = 'Early enough to be read.';
  else if (hours > 24) tail = 'An older post, so fewer people will see a reply.';
  else tail = 'Still active.';
  return {
    id: 'timing',
    anchor: { kind: 'stats', postId: post.id },
    title: 'Timing',
    body: `${plural(replies, 'reply', 'replies')} in ${agoLong(post.createdAt, now)}. ${tail}`,
  };
}

/** Settings > Density > Compact shows X's own pages (Deck columns, the reply box) at 85%. */
function xZoom(settings: Settings): number {
  return settings.general.density === 'compact' ? 0.85 : 1;
}
