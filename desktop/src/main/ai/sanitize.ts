// The prompt boundary. Everything read from x.com is attacker-controlled text,
// and this is where it meets a model: control and invisible characters out,
// NFKC, a length cap, and nothing that looks like one of our own delimiters.
// The X module cleaned these strings once already; the caps live here because
// they are about prompt size, not storage.
//
// Non-ASCII characters in this folder are written as braced escapes
// (\u{2028}), never raw: raw separators break the build and invisible ones
// can't be reviewed.

/** Prompt caps, in characters (posts) or entries (lists). */
export const PROMPT_LIMITS = {
  focal: 4000,
  ancestors: 10,
  ancestor: 600,
  authorThread: 3,
  authorPost: 600,
  quoted: 600,
  name: 50,
  alt: 300,
  link: 120,
  intent: 500,
  ownPosts: 40,
  ownPost: 600,
} as const;

export const ELLIPSIS = '\u{2026}';

// Removed outright (same set as main/x/sanitize.ts):
// - C0/C1 control characters except \n and \t;
// - soft hyphen, zero-width space, LRM/RLM, word joiner and invisible operators, BOM;
// - bidi embeddings, overrides and isolates;
// - Unicode tag characters and supplementary variation selectors, which a person
//   never sees and a model reads.
// ZWJ/ZWNJ stay: emoji sequences and some scripts need them.
const INVISIBLE =
  /[\u{0}-\u{8}\u{B}-\u{1F}\u{7F}-\u{9F}\u{AD}\u{200B}\u{200E}\u{200F}\u{202A}-\u{202E}\u{2060}-\u{2064}\u{2066}-\u{2069}\u{FEFF}\u{E0000}-\u{E007F}\u{E0100}-\u{E01EF}]/gu;

const LINE_BREAKS = /\r\n?|[\u{2028}\u{2029}]/gu;

/**
 * Anything shaped like a delimiter the prompts use. X content can't close a
 * data block it was put in if it can't write the closing tag.
 */
const DELIMITER = /<\s*\/?\s*(?:x_thread|post|reading|intent|avoid|drafts?|user_posts|sample)\b[^>]*>/giu;

/** Repeats until nothing changes: removing one tag must not leave another, as in "<</x_thread>/x_thread>". */
function stripDelimiters(s: string): string {
  let prev: string;
  do {
    prev = s;
    s = s.replace(DELIMITER, '');
  } while (s !== prev);
  return s;
}

/** Cut to `max` characters on a code point boundary, marking the cut with an ellipsis. */
export function cap(s: string, max: number): string {
  if (s.length <= max) return s;
  return `${Array.from(s.slice(0, max)).slice(0, -1).join('').trimEnd()}${ELLIPSIS}`;
}

/** Multi-line X text for a prompt: post bodies. */
export function cleanPromptText(input: unknown, max: number): string {
  if (typeof input !== 'string' || !input) return '';
  const s = stripDelimiters(input.replace(LINE_BREAKS, '\n').normalize('NFKC').replace(INVISIBLE, ''))
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return cap(s, max);
}

/** One line of X text: names, alt text, link labels. */
export function cleanPromptLine(input: unknown, max: number): string {
  if (typeof input !== 'string' || !input) return '';
  return cap(cleanPromptText(input, max * 2).replace(/\s+/g, ' ').trim(), max);
}

/** A value inside a double-quoted attribute of a delimiter tag. */
export function attr(input: string): string {
  return input.replace(/"/g, "'").replace(/[<>]/g, '').trim();
}

/** X screen names: letters, digits and underscore, without the @. */
export function cleanHandle(input: unknown): string {
  if (typeof input !== 'string') return '';
  const m = /^@?([A-Za-z0-9_]{1,20})$/.exec(input.trim());
  return m ? m[1] : '';
}

/** What the user typed (intent, voice fields): trusted, but kept clean and bounded. */
export function cleanUserText(input: unknown, max: number): string {
  if (typeof input !== 'string' || !input) return '';
  return cap(stripDelimiters(input.replace(LINE_BREAKS, '\n').replace(INVISIBLE, '')).replace(/\n{3,}/g, '\n\n').trim(), max);
}

/** Text a model wrote: no invisible characters, normal line breaks. No NFKC, so an ellipsis stays one character. */
export function cleanModelText(input: unknown): string {
  if (typeof input !== 'string' || !input) return '';
  return input.replace(LINE_BREAKS, '\n').replace(INVISIBLE, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** One line a model wrote: titles, notes, the gist. */
export function cleanModelLine(input: unknown): string {
  return cleanModelText(input).replace(/\s+/g, ' ').trim();
}

/**
 * Shorten model prose to `max` characters: at a sentence end when one falls in
 * the last 40% of the budget, otherwise at a word boundary with an ellipsis.
 */
export function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  const head = text.slice(0, max);
  const sentence = Math.max(head.lastIndexOf('. '), head.lastIndexOf('! '), head.lastIndexOf('? '));
  if (sentence >= max * 0.6) return head.slice(0, sentence + 1);
  const space = head.lastIndexOf(' ', max - 1);
  return `${(space > max * 0.5 ? head.slice(0, space) : head.slice(0, max - 1)).replace(/[\s,;:]+$/u, '')}${ELLIPSIS}`;
}
