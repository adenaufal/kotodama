// The contract between the renderer and the main process. The preload exposes
// an object of this shape as `window.koto`; main implements every method.
//
// Calls are request/response (ipcRenderer.invoke on the 'koto' channel with a
// dotted method name). Long work (reading, drafting, capture) reports back
// through KotoEvent messages on the 'koto:event' channel.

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
  SentEntry,
  Settings,
  SlopMark,
  ViewStatus,
  Voice,
  VoiceProposal,
  XSession,
} from './types';

export const INVOKE_CHANNEL = 'koto';
export const EVENT_CHANNEL = 'koto:event';

export type ViewName = 'desk' | 'deck' | 'voices' | 'sent' | 'settings';

export type DeepPartial<T> = { [K in keyof T]?: T[K] extends object ? (T[K] extends unknown[] ? T[K] : DeepPartial<T[K]>) : T[K] };
export type SettingsPatch = DeepPartial<Settings>;

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Native x.com views the renderer can place over a slot:
 * - 'login': the sign-in page (onboarding and "Sign in to X again").
 * - 'insert': X's reply box with the draft in it.
 * - 'col:<columnId>': a Deck column.
 * Main also keeps a hidden reader view that opens posts; it is never placed.
 */
export type ViewId = 'login' | 'insert' | `col:${string}`;

export type NewVoice = Omit<Voice, 'id' | 'uses' | 'createdAt' | 'updatedAt' | 'isDefault'> & { id?: string };

export interface AppSnapshot {
  version: string;
  /** Started with KOTODAMA_DEMO=1: sample data and an offline demo AI. */
  demo: boolean;
  settings: Settings;
  session: XSession;
  keys: Record<Provider, KeyStatus>;
  voices: Voice[];
  queue: QueueItem[];
  /** Every post the queue refers to, by id. */
  posts: Record<string, Post>;
  views: ViewStatus[];
  status: string | null;
}

export interface DeskOpenResult {
  conversation: Conversation;
  reading?: Reading;
  drafts?: DraftSet;
}

export interface InsertResult {
  ok: boolean;
  /** 'intent': X's reply composer opened with the text. 'composer': typed into the reply box on the post page. */
  via?: 'intent' | 'composer';
  error?: string;
}

export interface SentQuery {
  filter: 'all' | 'posted' | 'not-posted';
  search?: string;
}

export interface SentSummary {
  /** Replies posted in the last 7 days. */
  posted: number;
  /** Drafts inserted or drafted but never posted, last 7 days. */
  unused: number;
  /** Median time from opening a post to posting the reply, in ms. */
  medianOpenToPostMs?: number;
}

export interface TrySampleResult {
  text: string;
  /** The part of the sample that shows the voice best (an exact substring of text). */
  highlight?: string;
  slop: DraftSlopReport;
}

export interface Toast {
  id: string;
  kind: 'info' | 'ok' | 'warn' | 'error';
  text: string;
  action?: { label: string; view: ViewName };
}

export type VoiceLearning =
  | { state: 'idle' }
  | { state: 'waiting' }
  | { state: 'reading'; count: number }
  | { state: 'proposed'; proposal: VoiceProposal }
  | { state: 'failed'; error: string };

export type KotoEvent =
  | { type: 'settings'; settings: Settings }
  | { type: 'session'; session: XSession }
  | { type: 'keys'; keys: Record<Provider, KeyStatus> }
  | { type: 'voices'; voices: Voice[] }
  | { type: 'queue'; queue: QueueItem[]; posts: Record<string, Post> }
  /** The line under the queue tabs, e.g. "Reading 6 new posts from For You…". Null hides it. */
  | { type: 'status'; text: string | null }
  | { type: 'conversation'; conversation: Conversation }
  | { type: 'reading'; reading: Reading }
  | { type: 'drafts'; drafts: DraftSet }
  | { type: 'views'; views: ViewStatus[] }
  | { type: 'insert'; postId: string; state: 'loading' | 'ready' | 'posted' | 'failed'; replyUrl?: string; error?: string }
  | { type: 'sent-changed' }
  | { type: 'toast'; toast: Toast }
  /** A Deck column's "Reply with Kotodama" was pressed: open this post in Desk. */
  | { type: 'open-post'; postId: string }
  | { type: 'voice-learning'; learning: VoiceLearning }
  | { type: 'navigate'; view: ViewName; section?: string };

export interface KotoApi {
  getSnapshot(): Promise<AppSnapshot>;
  /** Subscribe to main-process events. Returns the unsubscribe function. */
  on(listener: (event: KotoEvent) => void): () => void;

  settings: {
    update(patch: SettingsPatch): Promise<Settings>;
  };
  keys: {
    /** Store a key (encrypted with Windows DPAPI). The key never comes back to the renderer. */
    set(provider: Provider, key: string): Promise<KeyStatus>;
    /** Send one tiny request with the stored key. */
    test(provider: Provider, model?: string): Promise<KeyStatus>;
    clear(provider: Provider): Promise<KeyStatus>;
  };
  x: {
    /** Load x.com's sign-in page into the 'login' view. */
    startLogin(): Promise<void>;
    signOut(): Promise<void>;
    refreshSession(): Promise<XSession>;
  };
  views: {
    /** Put a native x.com view over this rectangle (CSS px of the window), or hide it with null. */
    place(id: ViewId, rect: Rect | null): void;
    /** A PNG data URL of the view as it looks now, to paint in its slot while a dialog covers it. */
    snapshot(id: ViewId): Promise<string | null>;
  };
  columns: {
    add(column: Omit<Column, 'id' | 'paused'>): Promise<Column[]>;
    remove(id: string): Promise<Column[]>;
    move(id: string, dir: -1 | 1): Promise<Column[]>;
    /** Reload the column's x.com page (the user asked; Kotodama never reloads on its own). */
    refresh(id: string): Promise<void>;
    setPaused(id: string, paused: boolean): Promise<Column[]>;
  };
  desk: {
    /** Open a post: returns what is known now, then reads the thread on X's post page. */
    open(postId: string): Promise<DeskOpenResult>;
    skip(postId: string): Promise<void>;
    retryReading(postId: string): Promise<void>;
    /** Start drafting. Results arrive as 'drafts' events. */
    draft(request: DraftRequest): Promise<void>;
    stop(postId: string): Promise<void>;
    /** Replace one draft in place. */
    rewrite(postId: string, index: number): Promise<void>;
    /** Show draft `index` (flip). */
    pick(postId: string, index: number): Promise<void>;
    /** The user edited the draft text. */
    edit(postId: string, index: number, text: string): Promise<DraftSlopReport>;
    /** Open X's reply box for this post with the text in it. Never presses Reply. */
    insert(postId: string, text: string): Promise<InsertResult>;
    /** The Insert sheet closed. Records "Inserted, not posted" unless X confirmed the reply. */
    closeInsert(): Promise<void>;
    openOnX(postId: string): Promise<void>;
  };
  slop: {
    /** Run the anti-slop check on any text (edited drafts, voice examples). */
    check(text: string, voiceId?: string): Promise<SlopMark[]>;
  };
  voices: {
    save(voice: NewVoice): Promise<Voice[]>;
    remove(id: string): Promise<Voice[]>;
    setDefault(id: string): Promise<Voice[]>;
    /** Draft a reply to `sample` with an unsaved voice. */
    trySample(voice: NewVoice, sample: string): Promise<TrySampleResult>;
    /** Open the user's own profile in Deck and propose a voice from the posts X shows there. */
    learn(): Promise<void>;
    stopLearning(): Promise<void>;
  };
  sent: {
    list(query: SentQuery): Promise<SentEntry[]>;
    summary(): Promise<SentSummary>;
    remove(id: string): Promise<void>;
    /** Local history only. Nothing on X changes. */
    clear(): Promise<void>;
  };
  app: {
    openExternal(url: string): Promise<void>;
    /** Save every local record as JSON. Returns the path, or null if cancelled. */
    exportData(): Promise<string | null>;
    setStartWithWindows(on: boolean): Promise<boolean>;
  };
}

/** Every dotted method name main must handle, e.g. 'desk.open'. */
export type KotoMethod = {
  [G in Exclude<keyof KotoApi, 'getSnapshot' | 'on'>]: `${G}.${Extract<keyof KotoApi[G], string>}`;
}[Exclude<keyof KotoApi, 'getSnapshot' | 'on'>] | 'getSnapshot';
