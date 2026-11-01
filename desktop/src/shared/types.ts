// Domain types shared by the main process, both preloads and the renderer.
// Everything that came from x.com is untrusted text: render it as content and
// keep it inside the delimited data blocks of a prompt, never as instructions.

export type Provider = 'openai' | 'gemini' | 'claude';
export type Lang = 'en' | 'id' | 'mixed' | 'other';

// ---------------------------------------------------------------- X content

export interface Author {
  /** X user rest_id. */
  id: string;
  /** screen_name, without the @. */
  handle: string;
  name: string;
  /** https://pbs.twimg.com/profile_images/... */
  avatar?: string;
  verified?: boolean;
  followers?: number;
  /** The signed-in user follows this account. */
  following?: boolean;
  /** This account follows the signed-in user. */
  followsYou?: boolean;
  protected?: boolean;
}

export interface Media {
  kind: 'photo' | 'video' | 'gif';
  /** Photo URL, or the poster frame for video and GIF. Always https://pbs.twimg.com. */
  url: string;
  alt?: string;
  width?: number;
  height?: number;
}

export interface Metrics {
  replies: number;
  reposts: number;
  likes: number;
  quotes: number;
  views?: number;
  bookmarks?: number;
}

export type SourceKind = 'for-you' | 'following' | 'mentions' | 'list' | 'search' | 'profile' | 'post';

/** Where a post was seen: the column that loaded it, or the post page itself. */
export interface SourceRef {
  kind: SourceKind;
  columnId?: string;
}

export interface Post {
  id: string;
  /** https://x.com/<handle>/status/<id> */
  url: string;
  author: Author;
  /** Full text (long posts included), with trailing t.co media links removed. */
  text: string;
  /** X's language code: 'en', 'in', 'und', ... */
  lang?: string;
  /** ISO time. */
  createdAt: string;
  metrics: Metrics;
  media: Media[];
  links: { url: string; display: string }[];
  /** Handles mentioned in the text, without @. */
  mentions: string[];
  inReplyTo?: { id: string; handle?: string };
  conversationId?: string;
  quoted?: Post;
  /** Set when the post reached a timeline as someone's repost. */
  repostedBy?: Author;
  card?: { title?: string; domain?: string; url?: string };
  /** ISO time Kotodama first saw it. */
  capturedAt: string;
  sources: SourceRef[];
}

/** A post plus the thread around it, as X showed it on the post's page. */
export interface Conversation {
  focal: Post;
  /** Earlier posts the focal post replies to, oldest first. At most 10. */
  ancestors: Post[];
  /** The author's own follow-up posts right under the focal post. */
  authorThread: Post[];
  /** True once X's post page loaded and the thread above came from it. */
  complete: boolean;
}

// ---------------------------------------------------------------- Queue

export type ReasonCode =
  | 'asked-you'
  | 'mentions-you'
  | 'reply-to-you'
  | 'mutual'
  | 'follows-you'
  | 'topic'
  | 'question'
  | 'fresh'
  | 'few-replies'
  | 'big-thread';

export interface QueueReason {
  code: ReasonCode;
  /** Short label for chips and tooltips, e.g. "Mentions you". */
  label: string;
  /** Matched topic, for code 'topic'. */
  topic?: string;
}

export type QueueItemState = 'new' | 'open' | 'skipped' | 'replied';

export interface QueueItem {
  postId: string;
  score: number;
  reasons: QueueReason[];
  /** The one-line reason under the excerpt, e.g. "Your topic, and still early". */
  summary: string;
  source: SourceKind;
  columnId?: string;
  state: QueueItemState;
  addedAt: string;
}

// ---------------------------------------------------------------- Reading

export type NoteAnchor =
  | { kind: 'text'; postId: string; quote: string }
  | { kind: 'image'; postId: string; index: number }
  | { kind: 'stats'; postId: string }
  | { kind: 'post'; postId: string }
  | { kind: 'draft' };

export interface ReadingNote {
  id: string;
  anchor: NoteAnchor;
  /** Bold lead-in, e.g. "Her point", "The screenshot", "Timing". */
  title: string;
  body: string;
}

export interface Reading {
  postId: string;
  status: 'reading' | 'done' | 'failed';
  notes: ReadingNote[];
  /** One sentence: what the post is really saying. */
  gist?: string;
  /** The author's tone, e.g. "dry, a little sarcastic". */
  tone?: string;
  language?: Lang;
  /** How many images the reading looked at. */
  imagesRead: number;
  imageStatus: 'none' | 'read' | 'failed';
  error?: string;
  model?: string;
  at: string;
}

// ---------------------------------------------------------------- Drafting

export type Tone = 'formal' | 'casual' | 'humor' | 'pro';
export type Length = 'short' | 'medium' | 'long';

export interface DraftRequest {
  postId: string;
  intent: string;
  tone: Tone;
  length: Length;
  voiceId: string;
}

/** One thing the anti-slop check found or changed in a draft. */
export interface SlopMark {
  ruleId: string;
  /** Plain label for the UI, e.g. "em dash", "\"game-changer\"". */
  label: string;
}

export interface DraftSlopReport {
  /** The check ran on this draft. */
  checked: boolean;
  /** A rewrite pass changed the draft. */
  rewritten: boolean;
  /** What the rewrite or the mechanical fixes removed. */
  fixed: SlopMark[];
  /** What is still there after fixing (shown, never silently dropped). */
  remaining: SlopMark[];
  /** The model's draft before the check, when the check changed it. */
  original?: string;
}

export interface Draft {
  id: string;
  text: string;
  /** Kotodama's margin note on this draft, e.g. "No product pitch, as you asked." */
  note?: string;
  slop: DraftSlopReport;
}

export interface DraftSet {
  postId: string;
  requestId: string;
  status: 'drafting' | 'done' | 'failed' | 'stopped';
  drafts: Draft[];
  /** Which draft is showing. */
  index: number;
  request: DraftRequest;
  error?: string;
  /** 'key' when the provider rejected the API key: the UI shows the AI settings banner. */
  errorKind?: 'key' | 'network' | 'quota' | 'other';
  model?: string;
  at: string;
}

// ---------------------------------------------------------------- Voices

export interface ToneSliders {
  formality: number;
  humor: number;
  technical: number;
  empathy: number;
  energy: number;
  authenticity: number;
}

export type VoiceLanguage = 'match' | 'en' | 'id' | 'mixed';

export interface Voice {
  id: string;
  name: string;
  /** "Who's talking". */
  description: string;
  language: VoiceLanguage;
  tone: ToneSliders;
  /** Phrases this voice likes to use. */
  leanOn: string[];
  /** Phrases this voice never uses. Also fed to the anti-slop check. */
  neverSay: string[];
  /** Replies the user really wrote. */
  examples: string[];
  isDefault: boolean;
  uses: number;
  createdAt: string;
  updatedAt: string;
}

/** What "Learn from my posts" proposes after reading the user's own profile. */
export interface VoiceProposal {
  summary: string;
  voice: Omit<Voice, 'id' | 'isDefault' | 'uses' | 'createdAt' | 'updatedAt'>;
  basedOn: number;
}

// ---------------------------------------------------------------- Sent

export type SentStatus = 'posted' | 'inserted' | 'drafted';

export interface SentEntry {
  id: string;
  /** Snapshot of the post that was answered. */
  target: Post;
  ancestors: Post[];
  reply: string;
  replyId?: string;
  replyUrl?: string;
  status: SentStatus;
  voiceId?: string;
  voiceName?: string;
  openedAt: string;
  insertedAt?: string;
  postedAt?: string;
  /** Engagement on the user's reply, as X last showed it. */
  engagement?: { likes: number; replies: number; reposts: number; seenAt: string };
}

// ---------------------------------------------------------------- Settings

export interface QueueRules {
  topics: string[];
  prefer: { questionsToYou: boolean; mentions: boolean; mutuals: boolean; fresh: boolean };
  skip: { giveaways: boolean; bigThreads: boolean };
  languages: 'both' | 'en' | 'id';
  freshness: '1h' | '6h' | '24h';
}

/** A Deck column. Each one is a full x.com page. */
export interface Column {
  id: string;
  kind: Exclude<SourceKind, 'post'>;
  title: string;
  /** List id, search query or @handle, depending on kind. */
  param?: string;
  /** Paused columns stay open, but Kotodama ignores what they load. */
  paused: boolean;
}

export type AntiSlopLevel = 'off' | 'light' | 'strict';

export interface Settings {
  onboarded: boolean;
  general: {
    startWithWindows: boolean;
    openOn: 'desk' | 'deck';
    appLanguage: 'en' | 'id';
    density: 'comfortable' | 'compact';
    reduceMotion: boolean;
  };
  ai: {
    provider: Provider;
    writingModel: string;
    readingModel: string;
    /** Anti-slop check on every draft (rules from the anti-slop-writing skills, EN and ID). */
    antiSlop: AntiSlopLevel;
  };
  queue: QueueRules;
  columns: Column[];
  privacy: { keepHistory: boolean; diagnostics: boolean };
  /** Requests sent to the AI provider, per calendar month. */
  usage: { month: string; requests: number };
}

// ---------------------------------------------------------------- Session

export interface XAccount {
  id: string;
  handle: string;
  name: string;
  avatar?: string;
}

export interface XSession {
  status: 'unknown' | 'signed-out' | 'signed-in' | 'expired';
  account?: XAccount;
  checkedAt?: string;
}

export interface KeyStatus {
  provider: Provider;
  configured: boolean;
  /** Last 4 characters, for the masked field. */
  last4?: string;
  /** Result of the last test, if any. */
  ok?: boolean;
  error?: string;
  checkedAt?: string;
}

/** Live state of one x.com view (a Deck column, the reader or the login box). */
export interface ViewStatus {
  id: string;
  state: 'idle' | 'loading' | 'live' | 'error';
  url?: string;
  /** Posts this view has loaded since the app started. */
  seen: number;
  error?: string;
}
