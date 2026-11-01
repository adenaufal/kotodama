// Renderer state. Main owns the truth; this store mirrors it from the snapshot
// and the KotoEvent stream, and adds UI-only state (current view, overlay,
// toasts, what the user typed in the ask bar).

import { create } from 'zustand';
import { defaultSettings } from '@shared/defaults';
import type { AppSnapshot, KotoEvent, Toast, ViewName, VoiceLearning } from '@shared/ipc';
import type {
  Conversation,
  DraftSet,
  KeyStatus,
  Length,
  Post,
  Provider,
  QueueItem,
  Reading,
  Settings,
  Tone,
  ViewStatus,
  Voice,
  XSession,
} from '@shared/types';

export interface Ask {
  intent: string;
  tone: Tone;
  length: Length;
  /** Empty means the default voice. */
  voiceId: string;
}

export interface InsertState {
  postId: string;
  state: 'loading' | 'ready' | 'posted' | 'failed';
  error?: string;
  replyUrl?: string;
}

export interface OverlayState {
  id: string;
  /** Free-form data for the overlay (e.g. which column a menu belongs to). */
  data?: unknown;
}

export interface AppState {
  ready: boolean;
  version: string;
  demo: boolean;
  settings: Settings;
  session: XSession;
  keys: Record<Provider, KeyStatus>;
  voices: Voice[];
  queue: QueueItem[];
  posts: Record<string, Post>;
  views: ViewStatus[];
  status: string | null;

  view: ViewName;
  /** Settings section, or another per-view sub-location. */
  section: string | null;
  overlay: OverlayState | null;
  toasts: Toast[];

  openPostId: string | null;
  conversations: Record<string, Conversation>;
  readings: Record<string, Reading>;
  drafts: Record<string, DraftSet>;
  asks: Record<string, Ask>;
  insert: InsertState | null;
  learning: VoiceLearning;
  /** Bumped when Sent history changes, so the Sent screen refetches. */
  sentVersion: number;
  /** Bumped on every deep link (#…), so screens can react to theirs. */
  linkVersion: number;
}

const noKeys = (): Record<Provider, KeyStatus> => ({
  claude: { provider: 'claude', configured: false },
  openai: { provider: 'openai', configured: false },
  gemini: { provider: 'gemini', configured: false },
});

export const useApp = create<AppState>(() => ({
  ready: false,
  version: '',
  demo: false,
  settings: defaultSettings(),
  session: { status: 'unknown' },
  keys: noKeys(),
  voices: [],
  queue: [],
  posts: {},
  views: [],
  status: null,
  view: 'desk',
  section: null,
  overlay: null,
  toasts: [],
  openPostId: null,
  conversations: {},
  readings: {},
  drafts: {},
  asks: {},
  insert: null,
  learning: { state: 'idle' },
  sentVersion: 0,
  linkVersion: 0,
}));

export const get = useApp.getState;
export const set = useApp.setState;

/** Load the snapshot and start listening to main. Called once from main.tsx. */
export async function boot(): Promise<void> {
  const koto = window.koto;
  koto.on(applyEvent);
  const snap: AppSnapshot = await koto.getSnapshot();
  set({
    ready: true,
    version: snap.version,
    demo: snap.demo,
    settings: snap.settings,
    session: snap.session,
    keys: snap.keys,
    voices: snap.voices,
    queue: snap.queue,
    posts: snap.posts,
    views: snap.views,
    status: snap.status,
    view: snap.settings.general.openOn,
  });
  applyDeepLink();
  window.addEventListener('hashchange', applyDeepLink);
}

/**
 * Deep links for QA and screenshots: #view=settings&section=ai&open=palette.
 * Screens read their own keys from `deepLink()` (e.g. post=<id>, state=…).
 */
function applyDeepLink(): void {
  const hash = deepLink();
  const view = hash.get('view') as ViewName | null;
  if (view) set({ view, section: hash.get('section'), overlay: null });
  const open = hash.get('open');
  if (open) set({ overlay: { id: open } });
  set((s) => ({ linkVersion: s.linkVersion + 1 }));
}

export function deepLink(): URLSearchParams {
  return new URLSearchParams(location.hash.slice(1));
}

function applyEvent(event: KotoEvent): void {
  switch (event.type) {
    case 'settings':
      set({ settings: event.settings });
      break;
    case 'session':
      set({ session: event.session });
      break;
    case 'keys':
      set({ keys: event.keys });
      break;
    case 'voices':
      set({ voices: event.voices });
      break;
    case 'queue':
      set((s) => ({ queue: event.queue, posts: { ...s.posts, ...event.posts } }));
      break;
    case 'status':
      set({ status: event.text });
      break;
    case 'conversation': {
      const c = event.conversation;
      set((s) => ({ conversations: { ...s.conversations, [c.focal.id]: c }, posts: { ...s.posts, [c.focal.id]: c.focal } }));
      break;
    }
    case 'reading':
      set((s) => ({ readings: { ...s.readings, [event.reading.postId]: event.reading } }));
      break;
    case 'drafts':
      set((s) => ({ drafts: { ...s.drafts, [event.drafts.postId]: event.drafts } }));
      break;
    case 'views':
      set({ views: event.views });
      break;
    case 'insert': {
      const { postId, state, error, replyUrl } = event;
      set((s) => (s.insert && s.insert.postId !== postId ? {} : { insert: { postId, state, error, replyUrl } }));
      break;
    }
    case 'sent-changed':
      set((s) => ({ sentVersion: s.sentVersion + 1 }));
      break;
    case 'toast':
      pushToast(event.toast);
      break;
    case 'open-post':
      void openPost(event.postId);
      break;
    case 'voice-learning':
      set({ learning: event.learning });
      break;
    case 'navigate':
      navigate(event.view, event.section ?? null);
      break;
  }
}

// ------------------------------------------------------------ UI actions

export function navigate(view: ViewName, section: string | null = null): void {
  set({ view, section, overlay: null });
}

export function openOverlay(id: string, data?: unknown): void {
  set({ overlay: { id, data } });
}

export function closeOverlay(): void {
  set({ overlay: null });
}

const toastTimers = new Map<string, number>();

export function pushToast(toast: Omit<Toast, 'id'> & { id?: string }): void {
  const id = toast.id ?? crypto.randomUUID();
  set((s) => ({ toasts: [...s.toasts.filter((t) => t.id !== id), { ...toast, id }].slice(-3) }));
  const ttl = toast.kind === 'error' || toast.kind === 'warn' ? 8000 : 5000;
  window.clearTimeout(toastTimers.get(id));
  toastTimers.set(id, window.setTimeout(() => dismissToast(id), ttl));
}

export function dismissToast(id: string): void {
  toastTimers.delete(id);
  set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
}

export async function updateSettings(patch: Parameters<Window['koto']['settings']['update']>[0]): Promise<Settings> {
  const settings = await window.koto.settings.update(patch);
  set({ settings });
  return settings;
}

/** A failed call's message as main wrote it, for toasts and inline errors. */
export function errorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  // ipcRenderer.invoke wraps errors: "Error invoking remote method 'koto': Error: <message>"
  return raw.replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
}

/** Show an error from a failed call as a toast, with the message main gave. */
export function reportError(error: unknown, prefix?: string): void {
  const message = errorMessage(error);
  pushToast({ kind: 'error', text: prefix ? `${prefix} ${message}` : message });
}

// ------------------------------------------------------------ Desk actions

export const DEFAULT_ASK: Ask = { intent: '', tone: 'casual', length: 'medium', voiceId: '' };

export function askFor(postId: string | null): Ask {
  return (postId && get().asks[postId]) || DEFAULT_ASK;
}

export function setAsk(postId: string, patch: Partial<Ask>): void {
  set((s) => ({ asks: { ...s.asks, [postId]: { ...askFor(postId), ...s.asks[postId], ...patch } } }));
}

/** Open a post in Desk: the conversation, its reading and any drafts. */
export async function openPost(postId: string): Promise<void> {
  set({ view: 'desk', openPostId: postId, overlay: null });
  try {
    const result = await window.koto.desk.open(postId);
    set((s) => ({
      conversations: { ...s.conversations, [postId]: result.conversation },
      readings: result.reading ? { ...s.readings, [postId]: result.reading } : s.readings,
      drafts: result.drafts ? { ...s.drafts, [postId]: result.drafts } : s.drafts,
    }));
  } catch (error) {
    reportError(error);
  }
}

/** Queue items still waiting, in queue order. */
export function liveQueue(queue: QueueItem[]): QueueItem[] {
  return queue.filter((q) => q.state === 'new' || q.state === 'open');
}

export async function draftNow(postId = get().openPostId): Promise<void> {
  if (!postId) return;
  // The palette can run this from any screen; the drafts show in Desk.
  if (get().view !== 'desk') set({ view: 'desk' });
  const ask = askFor(postId);
  const voiceId = ask.voiceId || get().voices.find((v) => v.isDefault)?.id || get().voices[0]?.id || '';
  try {
    await window.koto.desk.draft({ postId, intent: ask.intent.trim(), tone: ask.tone, length: ask.length, voiceId });
  } catch (error) {
    reportError(error);
  }
}

/** Open X's reply box with the showing draft. Kotodama never presses Reply. */
export async function insertNow(postId = get().openPostId): Promise<void> {
  if (!postId) return;
  const set_ = get().drafts[postId];
  const draft = set_?.drafts[set_.index];
  if (!draft) return;
  // The Insert sheet lives in Desk, so the palette's Insert switches there first.
  set({ view: 'desk', insert: { postId, state: 'loading' }, overlay: { id: 'insert' } });
  try {
    const result = await window.koto.desk.insert(postId, draft.text);
    if (!result.ok) set({ insert: { postId, state: 'failed', error: result.error } });
  } catch (error) {
    set({ insert: { postId, state: 'failed', error: error instanceof Error ? error.message : String(error) } });
  }
}

export async function closeInsert(): Promise<void> {
  const insert = get().insert;
  set({ insert: null, overlay: null });
  await window.koto.desk.closeInsert();
  if (insert && insert.state === 'ready') {
    pushToast({ kind: 'info', text: 'Not posted yet. The draft stays here, and Sent lists it as inserted.' });
  }
}
