// Pure helpers behind the Desk screen: queue tabs, what opens next, where each
// margin note sits, the highlight ranges inside post text, and the plain-English
// lines for the anti-slop notes. No React and no DOM here, so they stay testable.

import { agoLong, plural } from '@shared/format';
import { PICK_SCORE, SOURCE_LABELS } from '@shared/queue';
import type { Column, Conversation, DraftSet, DraftSlopReport, KeyStatus, Media, Post, QueueItem, ReadingNote, SlopMark } from '@shared/types';

// ------------------------------------------------------------ queue

export type TabId = 'picks' | 'for-you' | 'mentions' | 'lists';

/** `count` marks the tabs that show an <em> count, as the prototype does. */
export const TABS: { id: TabId; label: string; count: boolean }[] = [
  { id: 'picks', label: 'Picks', count: true },
  { id: 'for-you', label: 'For You', count: false },
  { id: 'mentions', label: 'Mentions', count: true },
  { id: 'lists', label: 'Lists', count: false },
];

/** The store's `section` doubles as the Desk tab (deep link: view=desk&section=mentions). */
export function asTab(section: string | null | undefined): TabId {
  return TABS.some((t) => t.id === section) ? (section as TabId) : 'picks';
}

export function inTab(item: QueueItem, tab: TabId): boolean {
  switch (tab) {
    case 'picks':
      return item.score >= PICK_SCORE;
    case 'for-you':
      // Following is the other home timeline; it has no tab of its own.
      return item.source === 'for-you' || item.source === 'following';
    case 'mentions':
      return item.source === 'mentions';
    case 'lists':
      return item.source === 'list';
  }
}

/**
 * The post to open once `id` leaves the list (skipped or replied): the next one
 * down in the list as it was, else the one above, else whatever is left.
 */
export function nextAfter(id: string, before: string[], after: string[]): string | null {
  const live = new Set(after.filter((x) => x !== id));
  const i = before.indexOf(id);
  if (i >= 0) {
    for (let j = i + 1; j < before.length; j++) if (live.has(before[j])) return before[j];
    for (let j = i - 1; j >= 0; j--) if (live.has(before[j])) return before[j];
  }
  return after.find((x) => x !== id) ?? null;
}

/** J (+1) and K (-1): the neighbour of the open post, or the first post when none is open. */
export function step(ids: string[], openId: string | null, dir: 1 | -1): string | null {
  if (!ids.length) return null;
  const i = openId ? ids.indexOf(openId) : -1;
  if (i < 0) return ids[0];
  return ids[Math.min(ids.length - 1, Math.max(0, i + dir))];
}


/** "For You", or the column's own title ("Indie builders ID"). Null for a post opened on its own. */
export function sourceLabel(item: QueueItem | undefined, post: Post | undefined, columns: Column[]): string | null {
  const ref = item ? { kind: item.source, columnId: item.columnId } : post?.sources.find((s) => s.kind !== 'post');
  if (!ref) return null;
  return columns.find((c) => c.id === ref.columnId)?.title ?? SOURCE_LABELS[ref.kind];
}

/** The excerpt for a post with no text. */
export function describeMedia(post: Post): string {
  const first = post.media[0];
  if (!first) return '';
  if (first.kind === 'video') return 'Video';
  if (first.kind === 'gif') return 'GIF';
  return post.media.length > 1 ? plural(post.media.length, 'photo') : 'Photo';
}

/**
 * What stops drafting. 'missing': no key for the chosen provider. 'rejected':
 * the provider turned the key down (main marks the key when a reading or a
 * draft fails with a key error; a failed draft set counts until a test passes).
 */
export type KeyIssue = 'missing' | 'rejected' | null;

export function keyIssue(key: KeyStatus | undefined, drafts?: DraftSet): KeyIssue {
  if (!key?.configured) return 'missing';
  if (key.ok === false) return 'rejected';
  if (drafts?.status === 'failed' && drafts.errorKind === 'key' && key.ok !== true) return 'rejected';
  return null;
}

/** The Draft button waits for a working key. A stale failed draft never blocks a retry. */
export function draftBlocked(key: KeyStatus | undefined): KeyIssue {
  if (!key?.configured) return 'missing';
  return key.ok === false ? 'rejected' : null;
}

/** "Last read 2 minutes ago, from For You and Mentions." for the caught-up queue. */
export function lastReadLine(capturedAt: (string | undefined)[], columns: string[], now = Date.now()): string {
  const latest = capturedAt.reduce<number>((max, t) => {
    const ms = t ? Date.parse(t) : NaN;
    return Number.isFinite(ms) && ms > max ? ms : max;
  }, 0);
  const from = columns.length ? `, from ${joinAnd(columns)}` : '';
  if (!latest) return columns.length ? `New picks show up as X loads ${joinAnd(columns)}.` : 'New picks show up as X loads posts in your columns.';
  return `Last read ${agoLong(new Date(latest).toISOString(), now)} ago${from}.`;
}

// ------------------------------------------------------------ text

/** X's language tag as an HTML lang: 'in' is Indonesian; 'und', 'qme', 'zxx' … say nothing. */
export function htmlLang(code: string | undefined): string | undefined {
  if (!code) return undefined;
  if (code === 'in') return 'id';
  return /^[a-z]{2,3}$/.test(code) && !/^(q[a-z]{2}|und|zxx)$/.test(code) ? code : undefined;
}

/** "a", "a and b", "a, b and c". */
export function joinAnd(items: string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

/**
 * Where `quote` sits in `text`: exactly, or else ignoring case, runs of
 * whitespace and the shape of quote marks. Null when it isn't there.
 */
export function findQuote(text: string, quote: string): [number, number] | null {
  const q = quote.trim();
  if (q.length < 3) return null;
  const at = text.indexOf(q);
  if (at >= 0) return [at, at + q.length];
  const pattern = Array.from(q)
    .map((ch) => {
      if (/\s/.test(ch)) return '\\s+';
      if (/['‘’]/.test(ch)) return "['‘’]";
      if (/["“”]/.test(ch)) return '["“”]';
      return ch.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
    })
    .join('')
    .replace(/(\\s\+)+/g, '\\s+');
  const m = new RegExp(pattern, 'iu').exec(text);
  return m ? [m.index, m.index + m[0].length] : null;
}

/** A highlight inside one post's text, tied to the note that explains it. */
export interface MarkRange {
  /** Note id. The <span class="mk"> carries data-anchor="note:<id>". */
  id: string;
  start: number;
  end: number;
  /** Stagger for the "rise" animation, in ms. */
  delay: number;
}

export interface Segment {
  text: string;
  mark?: MarkRange;
}

/** Cut `text` into plain and marked pieces. Rendered as text nodes only: X text is never HTML. */
export function segments(text: string, ranges: MarkRange[]): Segment[] {
  const out: Segment[] = [];
  let at = 0;
  for (const r of [...ranges].sort((a, b) => a.start - b.start)) {
    if (r.start < at || r.end > text.length || r.end <= r.start) continue;
    if (r.start > at) out.push({ text: text.slice(at, r.start) });
    out.push({ text: text.slice(r.start, r.end), mark: r });
    at = r.end;
  }
  if (at < text.length || !out.length) out.push({ text: text.slice(at) });
  return out;
}

// ------------------------------------------------------------ margin notes

/** What is on the page right now: which thread posts are expanded. */
export interface ThreadShape {
  conversation: Conversation;
  showEarlier: boolean;
  showLater: boolean;
}

export interface Anchors {
  /** Highlights per post id. */
  marks: Map<string, MarkRange[]>;
  /** Images a note talks about, as `${postId}:${index}`: they get the sakura ring. */
  images: Set<string>;
  /** The replies count in the focal post's stats row is marked (the timing note). */
  stats?: { delay: number };
  /** The data-anchor each reading note aligns to. */
  noteAnchor: Map<string, string>;
}

const STEP_MS = 80;

/** Media tiles shown per post (X attaches at most 4). */
export const MAX_TILES = 4;

/**
 * Decide where every reading note sits and what it marks. Text notes mark their
 * quote; image notes ring their image; the timing note marks the replies count.
 * A note whose post is folded away sits by the fold ("N earlier posts"), and a
 * quote that can't be found falls back to its post.
 */
export function anchorNotes(notes: ReadingNote[], shape: ThreadShape): Anchors {
  const { focal, ancestors, authorThread } = shape.conversation;
  // Every post on the page (or folded), in reading order, with where it sits.
  type Place = { post: Post; order: number; fold?: 'earlier' | 'later' };
  const places = new Map<string, Place>();
  const add = (post: Post, order: number, fold?: Place['fold']) => {
    if (places.has(post.id)) return;
    places.set(post.id, { post, order, fold });
    if (post.quoted) add(post.quoted, order + 0.5, fold);
  };
  ancestors.forEach((p, i) => add(p, i, shape.showEarlier ? undefined : 'earlier'));
  add(focal, ancestors.length);
  authorThread.forEach((p, i) => add(p, ancestors.length + 1 + i, shape.showLater ? undefined : 'later'));

  const postAnchor = (place: Place | undefined) => (!place ? `post:${focal.id}` : place.fold ?? `post:${place.post.id}`);

  const found: (MarkRange & { postId: string; order: number })[] = [];
  const images = new Set<string>();
  const noteAnchor = new Map<string, string>();
  let stats = false;

  for (const note of notes) {
    const a = note.anchor;
    if (a.kind === 'draft') {
      noteAnchor.set(note.id, 'draft');
      continue;
    }
    const place = places.get(a.postId);
    if (a.kind === 'text') {
      const target = place ?? places.get(focal.id)!;
      const at = target.fold ? null : findQuote(target.post.text, a.quote);
      const clash = at && found.some((f) => f.postId === target.post.id && at[0] < f.end && f.start < at[1]);
      if (at && !clash) {
        found.push({ id: note.id, start: at[0], end: at[1], delay: 0, postId: target.post.id, order: target.order });
        noteAnchor.set(note.id, `note:${note.id}`);
      } else {
        noteAnchor.set(note.id, postAnchor(target));
      }
    } else if (a.kind === 'image') {
      if (place && !place.fold && a.index < MAX_TILES && place.post.media[a.index]) {
        images.add(`${a.postId}:${a.index}`);
        noteAnchor.set(note.id, `img:${a.postId}:${a.index}`);
      } else {
        noteAnchor.set(note.id, postAnchor(place));
      }
    } else if (a.kind === 'stats') {
      if (!place || place.post.id === focal.id) {
        stats = true;
        noteAnchor.set(note.id, `stats:${focal.id}`);
      } else {
        noteAnchor.set(note.id, postAnchor(place));
      }
    } else {
      noteAnchor.set(note.id, postAnchor(place));
    }
  }

  // Highlights rise one after another down the page, then the replies count.
  found.sort((x, y) => x.order - y.order || x.start - y.start);
  const marks = new Map<string, MarkRange[]>();
  found.forEach((f, i) => {
    const list = marks.get(f.postId) ?? [];
    list.push({ id: f.id, start: f.start, end: f.end, delay: STEP_MS * (i + 1) });
    marks.set(f.postId, list);
  });
  return { marks, images, stats: stats ? { delay: STEP_MS * (found.length + 2) } : undefined, noteAnchor };
}

/** The first media grid on the page, for "Couldn't read the image". */
export function firstMediaPost(c: Conversation): Post | undefined {
  return [c.focal, c.focal.quoted].find((p): p is Post => !!p && p.media.length > 0);
}

/** "Reading the thread and 1 image…". The reading looks at up to 4 images. */
export function readingLine(c: Conversation): string {
  const media: Media[] = [c.focal, c.focal.quoted, ...c.ancestors].flatMap((p) => p?.media ?? []);
  const images = Math.min(4, media.length);
  const what = c.ancestors.length || c.authorThread.length ? 'the thread' : 'the post';
  return `Reading ${what}${images ? ` and ${plural(images, 'image')}` : ''}…`;
}

// ------------------------------------------------------------ anti-slop notes

/** Words that read wrong with "a"/"an" in front. */
const UNCOUNTED = new Set(['emoji', 'puffery', 'hype', 'jargon', 'slang', 'translationese', 'filler']);

/** "em dash" → "an em dash", "\"game-changer\"" stays as it is, "hashtags" stays plural. */
export function withArticle(label: string): string {
  const l = label.trim();
  if (!l || /^["“'‘(]/.test(l) || /^(a|an|the)\s/i.test(l)) return l;
  if (/s$/i.test(l) || UNCOUNTED.has(l.toLowerCase())) return l;
  return /^[aeiou]/i.test(l) ? `an ${l}` : `a ${l}`;
}

/** The labels as one phrase, each once, at most `max` named: "an em dash, \"delve\" and 2 more". */
export function slopList(marks: SlopMark[], max = 4): string {
  const seen = new Set<string>();
  const labels: string[] = [];
  for (const m of marks) {
    const key = m.label.trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    labels.push(withArticle(m.label));
  }
  if (labels.length > max) return joinAnd([...labels.slice(0, max - 1), `${labels.length - max + 1} more`]);
  return joinAnd(labels);
}

/**
 * What the check took out and is still out. An edit can put a tell back; then
 * it belongs to "Still sounds generic", not to "Took out".
 */
export function stillFixed(slop: DraftSlopReport): SlopMark[] {
  return slop.fixed.filter((f) => !slop.remaining.some((r) => r.ruleId === f.ruleId && r.label === f.label));
}

/** Body of the "Plain words" note: what the check took out. */
export function fixedLine(fixed: SlopMark[]): string {
  return `Took out ${slopList(fixed)}.`;
}

/** Body of the "Still sounds generic" note: what is still there. */
export function remainingLine(remaining: SlopMark[]): string {
  return `Has ${slopList(remaining)}.`;
}
