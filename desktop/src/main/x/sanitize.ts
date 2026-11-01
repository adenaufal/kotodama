// Everything read from x.com is untrusted text that ends up on screen and
// inside model prompts. Every string the X module keeps passes through here:
// control and invisible characters out, NFKC, a length cap. URLs are kept only
// for the hosts and schemes we expect.

export const LIMITS = {
  /** Long posts run to 25k characters; the cap bounds prompt size, not normal posts. */
  text: 10_000,
  name: 50,
  alt: 1_000,
  cardTitle: 300,
  domain: 100,
  linkDisplay: 120,
  url: 2_048,
} as const;

// Removed outright:
// - C0/C1 control characters except \n and \t;
// - zero-width space, soft hyphen, LRM/RLM/ALM, word joiner and invisible
//   operators, BOM, interlinear annotation marks;
// - the blank "filler" letters people use for invisible names and text
//   (Hangul fillers, Khmer inherent vowels, Mongolian vowel separator);
// - bidi embeddings, overrides and isolates (they reorder text on screen);
// - Unicode tag characters and supplementary variation selectors: invisible to
//   a person reading the post, readable by a model, so they can smuggle
//   instructions into a prompt.
// ZWJ/ZWNJ (U+200C/D) and U+FE00-FE0F stay: emoji sequences and some scripts need them.
// Every character here is written as an escape: raw invisible characters
// (U+2028/2029 above all) inside a regex literal are a syntax error waiting to happen.
const INVISIBLE =
  /[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u00AD\u061C\u115F\u1160\u17B4\u17B5\u180E\u200B\u200E\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\u3164\uFEFF\uFFA0\uFFF9-\uFFFB\u{E0000}-\u{E007F}\u{E0100}-\u{E01EF}]/gu;

/** Multi-line text: post bodies, alt text. */
export function cleanText(input: unknown, max: number = LIMITS.text): string {
  if (typeof input !== 'string' || !input) return '';
  const s = input
    .replace(/\r\n?|[\u2028\u2029]/g, '\n')
    .normalize('NFKC')
    .replace(INVISIBLE, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return cap(s, max);
}

/** One line: names, titles, domains. */
export function cleanLine(input: unknown, max: number): string {
  if (typeof input !== 'string' || !input) return '';
  return cap(cleanText(input, max * 2).replace(/\s+/g, ' ').trim(), max);
}

function cap(s: string, max: number): string {
  if (s.length <= max) return s;
  // Cut on a code point boundary so a surrogate pair is never split.
  return `${Array.from(s.slice(0, max)).slice(0, -1).join('').trimEnd()}…`;
}

/** X screen names: letters, digits and underscore, without the @. */
export function cleanHandle(input: unknown): string {
  if (typeof input !== 'string') return '';
  const m = /^@?([A-Za-z0-9_]{1,20})$/.exec(input.trim());
  return m ? m[1] : '';
}

/** Numeric X ids (posts, users, lists). */
export function cleanId(input: unknown): string | undefined {
  const s = typeof input === 'number' && Number.isSafeInteger(input) ? String(input) : input;
  return typeof s === 'string' && /^\d{1,25}$/.test(s) ? s : undefined;
}

/** A count X sent as a number or a numeric string ("12034"). */
export function cleanCount(input: unknown): number | undefined {
  const n = typeof input === 'string' && /^\d{1,15}$/.test(input.trim()) ? Number(input.trim()) : input;
  return typeof n === 'number' && Number.isFinite(n) && n >= 0 ? Math.round(n) : undefined;
}

const IMAGE_HOSTS = new Set(['pbs.twimg.com', 'abs.twimg.com']);

/** Only https pbs.twimg.com / abs.twimg.com: X's page never picks what Kotodama fetches. */
export function cleanImageUrl(input: unknown): string | undefined {
  const url = parseUrl(input);
  if (!url || url.protocol !== 'https:' || !IMAGE_HOSTS.has(url.hostname) || url.port) return undefined;
  return url.toString();
}

/** Links shown to the user and opened in their browser: http(s) only, no credentials. */
export function cleanLinkUrl(input: unknown): string | undefined {
  const url = parseUrl(input);
  if (!url || (url.protocol !== 'https:' && url.protocol !== 'http:')) return undefined;
  const s = url.toString();
  return s.length <= LIMITS.url ? s : undefined;
}

function parseUrl(input: unknown): URL | undefined {
  if (typeof input !== 'string' || !input || input.length > LIMITS.url) return undefined;
  try {
    const url = new URL(input.trim());
    return url.username || url.password ? undefined : url;
  } catch {
    return undefined;
  }
}

/** X's language codes: 'en', 'in', 'und', 'zh-cn', 'qme'. */
export function cleanLang(input: unknown): string | undefined {
  return typeof input === 'string' && /^[a-z]{2,3}(?:-[a-z0-9]{2,8})?$/i.test(input) ? input.toLowerCase() : undefined;
}
