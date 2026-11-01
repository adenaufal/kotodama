// readConversation: the reading model reads the thread and up to 4 images and
// writes Kotodama's margin notes. Image failures never fail the reading: it
// goes on from the text, with imageStatus 'failed'. Core adds the timing note.

import type { Conversation, Lang, NoteAnchor, Post, ReadingNote, XAccount } from '@shared/types';
import { readingModel, type AiConfig, type ReadingResult } from './config';
import { AiError, isAbortError, throwIfAborted } from './errors';
import { isObject, list, num, parseJsonObject, str, type JsonObject } from './json';
import { NO_GENDER, THREAD_RULE, userLabel } from './prompt';
import { clip, cleanModelLine } from './sanitize';
import { imageCandidates, postLabel, threadBlock, viewThread, type ImageCandidate, type ImageSlot, type ThreadPost, type ThreadView } from './thread';
import type { AiDeps, InlineImage, Part } from './types';

export const NOTE_BODY_MAX = 140;
export const MAX_TEXT_NOTES = 3;
const READ_MAX_TOKENS = 900;

export const READ_SYSTEM = [
  "You are Kotodama's reader. The user is about to reply to a post on X. Read the whole conversation and any attached images, then write short margin notes that help them reply.",
  '',
  THREAD_RULE,
  '',
  'Return JSON only, no prose and no code fence, in this shape:',
  '{"gist":"...","tone":"...","language":"en","notes":[{"kind":"text","post":"p3","quote":"...","title":"...","body":"..."},{"kind":"image","image":1,"title":"...","body":"..."},{"kind":"post","post":"p1","title":"...","body":"..."}]}',
  '',
  'Notes:',
  '- "text": a point made in a post. "quote" copies a short phrase from that post\'s text exactly, character for character (3 to 12 words).',
  '- "image": what an attached image shows and why it matters to the post. "image" is its number. One note per attached image; none for images that are not attached.',
  '- "post": an earlier post, or the quoted post, that changes how the focal post reads.',
  '- At most 3 notes of kind "text" or "post", most important first. Focus on the focal post.',
  '- title: 1 to 3 words, e.g. "The point", "The screenshot", "The ask", "The joke".',
  '- body: plain and specific, in English, at most 140 characters. No hype, no advice on how to reply.',
  "- Don't comment on timing, reply counts or engagement.",
  `- ${NO_GENDER}`,
  '',
  'gist: one sentence in English: what the focal post is really saying.',
  'tone: a few words for the author\'s tone, e.g. "dry, a little sarcastic".',
  'language: the focal post\'s language: "en", "id" (Indonesian), "mixed" (both in one post) or "other".',
].join('\n');

interface Loaded {
  slot: ImageSlot;
  image: InlineImage;
}

async function loadImages(deps: AiDeps, candidates: ImageCandidate[], signal?: AbortSignal): Promise<{ loaded: Loaded[]; failed: ImageCandidate[] }> {
  const settled = await Promise.allSettled(candidates.map((c) => deps.loadImage(c.url, signal)));
  throwIfAborted(signal);
  const loaded: Loaded[] = [];
  const failed: ImageCandidate[] = [];
  settled.forEach((r, i) => {
    if (r.status === 'fulfilled') loaded.push({ slot: { ...candidates[i], n: loaded.length + 1 }, image: r.value });
    else failed.push(candidates[i]);
  });
  return { loaded, failed };
}

export function readParts(view: ThreadView, loaded: Loaded[], failed: ImageCandidate[], now: number = Date.now()): Part[] {
  const parts: Part[] = [];
  for (const { slot, image } of loaded) {
    parts.push({ type: 'text', text: `Image ${slot.n}, from ${slot.ref}:` });
    parts.push({ type: 'image', mediaType: image.mediaType, data: image.data });
  }
  const lines = [threadBlock(view, { attached: loaded.map((l) => l.slot), failed }, now), ''];
  if (!view.complete) lines.push('Some earlier posts in this thread may be missing.');
  const who = userLabel(view);
  lines.push(`The focal post is ${postLabel(view.focal)}. ${who[0].toUpperCase()}${who.slice(1)} will reply to it.`);
  lines.push(loaded.length ? `${loaded.length === 1 ? 'One image is' : `${loaded.length} images are`} attached, numbered as in the thread.` : 'No images are attached.');
  lines.push('Write the reading as JSON.');
  parts.push({ type: 'text', text: lines.join('\n') });
  return parts;
}

// ------------------------------------------------------------ quotes

const FOLD: Record<string, string> = {
  '\u{2018}': "'",
  '\u{2019}': "'",
  '\u{201C}': '"',
  '\u{201D}': '"',
  '\u{2013}': '-',
  '\u{2014}': '-',
};

/** Lowercased text with whitespace runs as one space, mapped back to the original's indices. */
function fold(text: string): { folded: string; starts: number[]; ends: number[] } {
  let folded = '';
  const starts: number[] = [];
  const ends: number[] = [];
  let i = 0;
  let inSpace = false;
  for (const ch of text) {
    const at = i;
    i += ch.length;
    if (/\s/u.test(ch)) {
      if (inSpace) {
        ends[ends.length - 1] = i;
        continue;
      }
      inSpace = true;
      folded += ' ';
      starts.push(at);
      ends.push(i);
      continue;
    }
    inSpace = false;
    const low = (FOLD[ch] ?? ch).toLowerCase();
    for (let k = 0; k < low.length; k++) {
      folded += low[k];
      starts.push(at);
      ends.push(i);
    }
  }
  return { folded, starts, ends };
}

/** The model's quote without the quotation marks or ellipses it sometimes adds. */
export function trimQuote(raw: string): string {
  return cleanModelLine(raw)
    .replace(/^(?:\.{3}|\u{2026})\s*/u, '')
    .replace(/\s*(?:\.{3}|\u{2026})$/u, '')
    .replace(/^["'\u{201C}\u{201D}\u{2018}\u{2019}]+|["'\u{201C}\u{201D}\u{2018}\u{2019}]+$/gu, '')
    .trim();
}

/**
 * `quote` as it really appears in `text`: the exact substring, or the
 * substring a case- and whitespace-insensitive match finds. Null if neither.
 */
export function findQuote(text: string, quote: string): string | null {
  if (quote.length < 3 || !/[\p{L}\p{N}]/u.test(quote)) return null;
  if (text.includes(quote)) return quote;
  const hay = fold(text);
  const needle = fold(quote).folded.trim();
  if (!needle) return null;
  const at = hay.folded.indexOf(needle);
  if (at === -1) return null;
  const found = text.slice(hay.starts[at], hay.ends[at + needle.length - 1]).trim();
  return found || null;
}

/** A text anchor on the post that really contains the quote (the cited post first), or a post anchor on the cited post. */
export function anchorQuote(view: ThreadView, texts: Map<string, string>, target: ThreadPost, rawQuote: string): NoteAnchor {
  const quote = trimQuote(rawQuote);
  if (quote) {
    for (const p of [target, ...view.posts.filter((x) => x !== target)]) {
      const found = findQuote(texts.get(p.id) ?? p.text, quote);
      if (found) return { kind: 'text', postId: p.id, quote: found };
    }
  }
  return { kind: 'post', postId: target.id };
}

// ------------------------------------------------------------ notes

function findPost(view: ThreadView, ref: unknown): ThreadPost | undefined {
  const s = str(ref).trim().toLowerCase().replace(/^@/, '');
  if (!s) return undefined;
  const byRef = view.posts.find((p) => p.ref === s || p.id === s || (/^\d{1,2}$/.test(s) && p.ref === `p${s}`));
  if (byRef) return byRef;
  const byAuthor = view.posts.filter((p) => p.handle.toLowerCase() === s);
  return byAuthor.find((p) => p.role === 'focal') ?? byAuthor[byAuthor.length - 1];
}

function noteKind(raw: JsonObject): 'text' | 'image' | 'post' {
  const k = str(raw.kind).toLowerCase();
  if (k === 'image' || (!k && raw.image !== undefined)) return 'image';
  if (k === 'post') return 'post';
  if (k === 'text' || k === 'quote') return 'text';
  return str(raw.quote) ? 'text' : 'post';
}

function noteTitle(raw: unknown, fallback: string): string {
  const words = cleanModelLine(raw).replace(/[\s:.!,;-]+$/u, '').split(' ').filter(Boolean).slice(0, 3);
  return words.length ? clip(words.join(' '), 40) : fallback;
}

export function buildNotes(data: JsonObject, view: ThreadView, texts: Map<string, string>, slots: ImageSlot[]): ReadingNote[] {
  const notes: Omit<ReadingNote, 'id'>[] = [];
  const usedImages = new Set<number>();
  let textOrPost = 0;
  for (const raw of list(data.notes)) {
    if (!isObject(raw)) continue;
    const body = clip(cleanModelLine(raw.body), NOTE_BODY_MAX);
    // Core adds the timing note itself.
    if (!body || /^timing\b/i.test(cleanModelLine(raw.title))) continue;
    const kind = noteKind(raw);
    if (kind === 'image') {
      const n = num(raw.image);
      const slot = slots.find((s) => s.n === n);
      if (!slot || usedImages.has(slot.n)) continue;
      usedImages.add(slot.n);
      notes.push({ anchor: { kind: 'image', postId: slot.postId, index: slot.index }, title: noteTitle(raw.title, 'The image'), body });
      continue;
    }
    if (textOrPost >= MAX_TEXT_NOTES) continue;
    textOrPost += 1;
    const target = findPost(view, raw.post) ?? view.focal;
    const anchor: NoteAnchor = kind === 'text' ? anchorQuote(view, texts, target, str(raw.quote)) : { kind: 'post', postId: target.id };
    notes.push({ anchor, title: noteTitle(raw.title, kind === 'text' ? 'The point' : 'Earlier post'), body });
  }
  return notes.map((n, i) => ({ id: `n${i + 1}`, ...n }));
}

function readingLanguage(raw: unknown, focal: Post, deps: AiDeps): Lang {
  const s = str(raw).trim().toLowerCase();
  if (s === 'en' || s === 'id' || s === 'mixed' || s === 'other') return s;
  if (s === 'english') return 'en';
  if (s === 'in' || s === 'indonesian') return 'id';
  const x = (focal.lang ?? '').toLowerCase();
  if (x === 'en') return 'en';
  if (x === 'in' || x === 'id') return 'id';
  if (/^[a-z]{2}(?:-|$)/.test(x)) return 'other';
  return deps.slop.detectLang(focal.text);
}

function allPosts(conversation: Conversation): Post[] {
  const q = conversation.focal.quoted;
  return [...conversation.ancestors, conversation.focal, ...(q ? [q] : []), ...conversation.authorThread];
}

export async function readWith(deps: AiDeps, config: AiConfig, conversation: Conversation, viewer?: XAccount, now: number = Date.now()): Promise<ReadingResult> {
  throwIfAborted(config.signal);
  const view = viewThread(conversation, viewer);
  const model = readingModel(config);
  let { loaded, failed } = await loadImages(deps, imageCandidates(conversation, view), config.signal);

  const ask = (images: Loaded[]) =>
    deps.complete({
      model,
      system: READ_SYSTEM,
      parts: readParts(view, images, failed, now),
      maxTokens: READ_MAX_TOKENS,
      json: true,
      temperature: 0.2,
      signal: config.signal,
      cue: { task: 'read', view, attached: images.map((l) => l.slot) },
    });

  let answer;
  try {
    answer = await ask(loaded);
  } catch (error) {
    // A provider that can't take the images still gets to read the text.
    if (isAbortError(error) || !loaded.length || !(error instanceof AiError) || error.kind !== 'other') throw error;
    failed = [...failed, ...loaded.map((l) => l.slot)];
    loaded = [];
    answer = await ask([]);
  }

  const data = parseJsonObject(answer.text, 'notes');
  const texts = new Map(allPosts(conversation).map((p) => [p.id, p.text]));
  const slots = loaded.map((l) => l.slot);
  const hasMedia = view.posts.some((p) => p.media.length > 0);
  return {
    notes: buildNotes(data, view, texts, slots),
    gist: clip(cleanModelLine(data.gist), 240) || undefined,
    tone: clip(cleanModelLine(data.tone), 60) || undefined,
    language: readingLanguage(data.language, conversation.focal, deps),
    imagesRead: slots.length,
    imageStatus: slots.length ? 'read' : hasMedia ? 'failed' : 'none',
    model: answer.model,
  };
}
