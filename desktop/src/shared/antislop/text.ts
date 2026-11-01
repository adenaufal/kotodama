// Text helpers for the anti-slop rules. Pure string code (no DOM, no Node),
// shared by the main process and the renderer. Non-ASCII characters are
// written as \u{...} escapes, never raw.

/** Stand-in for URL and @mention characters (U+E000, private use), so no rule matches inside them. */
export const MASK = '\u{E000}';

export interface Span {
  start: number;
  end: number;
}

/**
 * One emoji with its variation selector, skin tone and ZWJ joins. Flags and
 * keycaps count; arrows, (c), (r), TM and the double !! and !? symbols do not,
 * since they show up in plain text.
 */
export const EMOJI_SOURCE =
  '(?:\\p{Regional_Indicator}{2}|[#*0-9]\\uFE0F?\\u20E3|(?![\\u00A9\\u00AE\\u203C\\u2049\\u2122\\u2194-\\u2199\\u21A9\\u21AA])\\p{Extended_Pictographic}[\\uFE0E\\uFE0F]?\\p{Emoji_Modifier}?(?:\\u200D\\p{Extended_Pictographic}[\\uFE0E\\uFE0F]?\\p{Emoji_Modifier}?)*)';

const EMOJI_AT = new RegExp(EMOJI_SOURCE, 'uy');

const URL_RE =
  /(?:\bhttps?:\/\/|\bwww\.)[^\s<>"'\u{201C}\u{201D}]+|(?<![\p{L}\p{N}@._-])[a-z0-9][a-z0-9-]*(?:\.[a-z0-9-]+)*\.(?:com|net|org|io|dev|app|ai|co|id|gg|xyz|ly|tv|sh|link)(?:\/[^\s<>"'\u{201C}\u{201D}]*)?(?![\p{L}\p{N}])/giu;
const MENTION_RE = /(?<![\p{L}\p{N}_])@[a-z0-9_]{1,15}(?![a-z0-9_])/giu;
const URL_TAIL_RE = /[.,!?;:)\]'"\u{201D}\u{2019}]+$/u;

/** Same-length copy of the text with URLs and @mentions replaced by MASK. */
export function maskNonProse(text: string): string {
  const hide = (s: string, re: RegExp) =>
    s.replace(re, (m) => {
      const body = m.replace(URL_TAIL_RE, '');
      return MASK.repeat(body.length) + m.slice(body.length);
    });
  return hide(hide(text, URL_RE), MENTION_RE);
}

/** Lowercase word tokens, keeping inner apostrophes, hyphens and %. */
export function words(text: string): string[] {
  return (text.toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}'\u{2019}%-]*/gu) ?? []).map((w) =>
    w.replace(/\u{2019}/gu, "'"),
  );
}

/** At least `min` letters: enough to read as content rather than decoration. */
export function hasLetters(text: string, min = 1): boolean {
  return (text.match(/\p{L}/gu)?.length ?? 0) >= min;
}

/** Any letter or digit: the span says something. */
export function hasWordChars(text: string): boolean {
  return /[\p{L}\p{N}]/u.test(text);
}

export function isUpper(ch: string): boolean {
  return ch !== ch.toLowerCase() && ch === ch.toUpperCase();
}

/** Each run of emoji (spaces between them allowed) as one span. */
export function emojiRuns(text: string): Span[] {
  const re = new RegExp(`${EMOJI_SOURCE}(?:[ \\t]*${EMOJI_SOURCE})*`, 'gu');
  return [...text.matchAll(re)].map((m) => ({ start: m.index, end: m.index + m[0].length }));
}

const ABBREVIATIONS = new Set(['e.g', 'i.e', 'vs', 'mr', 'mrs', 'ms', 'dr', 'prof', 'jl', 'hlm', 'tgl']);

function isAbbreviation(text: string, dot: number): boolean {
  const m = /([\p{L}.]+)$/u.exec(text.slice(Math.max(0, dot - 12), dot));
  return !!m && ABBREVIATIONS.has(m[1].toLowerCase());
}

/**
 * Sentences as trimmed spans. A sentence ends at . ! ? or an ellipsis followed
 * by a space, or at a line break. Closing quotes and emoji stuck to the
 * punctuation ("Done!" plus a party emoji) stay with their sentence.
 */
export function sentenceSpans(text: string): Span[] {
  const spans: Span[] = [];
  const push = (from: number, to: number) => {
    while (from < to && /\s/u.test(text[from])) from++;
    while (to > from && /\s/u.test(text[to - 1])) to--;
    if (to > from) spans.push({ start: from, end: to });
  };
  let start = 0;
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch === '\n') {
      push(start, i);
      start = i + 1;
      i += 1;
      continue;
    }
    if (ch === '.' || ch === '!' || ch === '?' || ch === '\u{2026}') {
      let j = i + 1;
      while (j < text.length && /[.!?\u{2026}]/u.test(text[j])) j++;
      while (j < text.length && /["')\]\u{201D}\u{2019}]/u.test(text[j])) j++;
      EMOJI_AT.lastIndex = j;
      for (let m = EMOJI_AT.exec(text); m; m = EMOJI_AT.exec(text)) {
        j += m[0].length;
        EMOJI_AT.lastIndex = j;
      }
      const atBreak = j >= text.length || /\s/u.test(text[j]);
      if (atBreak && !(ch === '.' && j === i + 1 && isAbbreviation(text, i))) {
        push(start, j);
        start = j;
      }
      i = j;
      continue;
    }
    i += 1;
  }
  push(start, text.length);
  return spans;
}

const QUOTES = '"\'\\u{201C}\\u{201D}\\u{2018}\\u{2019}';
const LEAD_RE = new RegExp(`^(?:[\\s${MASK}${QUOTES}(\\[]|${EMOJI_SOURCE})*`, 'u');
const MENTIONS_RE = new RegExp(`^[\\s${MASK}]*`, 'u');
const TAIL_RE = new RegExp(`(?:[\\s${MASK}${QUOTES})\\]]|${EMOJI_SOURCE}|#[\\p{L}\\p{N}_]+)*$`, 'u');

/** Where the reply's own words start: after spaces, masked @mentions, quotes and leading emoji. */
export function leadEnd(text: string): number {
  return LEAD_RE.exec(text)?.[0].length ?? 0;
}

/** End of the leading spaces and masked @mentions only. */
export function mentionsEnd(text: string): number {
  return MENTIONS_RE.exec(text)?.[0].length ?? 0;
}

/** Where trailing hashtags, emoji, quotes and masked links begin. */
export function tailStart(text: string): number {
  const m = TAIL_RE.exec(text);
  return m ? m.index : text.length;
}

/** The last sentence, ignoring trailing hashtags, emoji and links. */
export function lastSentence(text: string): Span | null {
  const spans = sentenceSpans(text.slice(0, tailStart(text)));
  return spans.length ? spans[spans.length - 1] : null;
}

export type Register = 'casual' | 'formal' | 'neutral';

// Informal Indonesian that is natural on X. Its presence makes a reply casual.
const ID_CASUAL = new Set(
  (
    'gue gua gw guwe lo lu elo elu loe aku kamu nggak ngga enggak engga gak ga gk ngak kagak udah udh dah aja aj ' +
    'doang banget bgt bngt sih kok deh dong nih tuh emang emg bikin gimana gmn kayak kyk kalo klo mending pengen ' +
    'pake gini gitu gtu yuk yg tp jg sm krn bro sis gan cuy guys gaes wkwk wkwkwk anjir ngerti nyari ngapain ' +
    'ngomong abis lho loh kan'
  ).split(' '),
);
const ID_FORMAL = new Set('tidak sudah bagaimana merupakan apakah silakan mohon saya adalah'.split(' '));

/** Register of a reply read as Indonesian. "Anda", or two formal markers with no casual ones, reads formal. */
export function idRegister(text: string): Register {
  const ws = words(text);
  if (ws.some((w) => ID_CASUAL.has(w))) return 'casual';
  if (ws.includes('anda') || ws.filter((w) => ID_FORMAL.has(w)).length >= 2) return 'formal';
  return 'neutral';
}

// Function words, slang included, for language detection.
export const EN_FUNCTION_WORDS = new Set(
  (
    "the a an and or but of to in on at for with from by about as into than then is are was were be been being am " +
    "it its it's this that these those i i'm i've i'd i'll you you're your we we're our us they they're their them " +
    "he she him her his my me not no don't doesn't didn't isn't aren't wasn't can't won't wouldn't shouldn't " +
    "couldn't do does did have has had will would can could should just so if what when how why who which there " +
    "here that's there's what's also too very really all any some only still more most much many because while " +
    "though yet ever never every each both other such out up get got yeah yep nope gonna wanna gotta kinda sorta y'all"
  ).split(' '),
);
export const ID_FUNCTION_WORDS = new Set(
  (
    'yang dan di ke dari ini itu untuk buat dengan sama tidak nggak ngga enggak gak ga gk tak bukan ada akan sudah ' +
    'udah belum belom juga saja aja karena soalnya jadi tapi tetapi kalau kalo atau bisa harus lagi masih sih kok ' +
    'deh dong kan nih tuh lah gue gua gw lo lu aku kamu saya kita kami mereka dia kalian banget bgt emang memang ' +
    'gimana bagaimana apa kenapa mengapa siapa mana pas biar supaya agar sangat lebih paling kayak seperti oleh ' +
    'pada para dalam tentang cuma hanya terus abis habis menurut setelah sebelum sampai sejak yg tp jg utk dgn krn ' +
    'sm udh blm doang makanya padahal walaupun meskipun tetap tetep pun nya telah sedang lho loh ya'
  ).split(' '),
);

// Casual words that only read as Indonesian ("guys", "bro" and "sis" are English too), plus
// everyday words that short replies lean on when they have few function words ("Mantap! Semoga sukses.").
const ID_HINT_WORDS = new Set([
  ...[...ID_CASUAL].filter((w) => !['guys', 'bro', 'sis'].includes(w)),
  ...(
    'sekali semoga terima kasih makasih setuju keren mantap bermanfaat bagus menarik orang sekarang banyak ' +
    'sedikit baru kerja pakai dulu nanti kemarin besok tahun waktu benar betul bener mau ingin tahu tau coba ' +
    'lihat liat punya iya harga mahal murah cepat lebih kurang semua setiap tiap sukses selalu hasil masalah'
  ).split(' '),
]);

/** Indonesian evidence for language detection: function words, casual and everyday words, -nya and -kan words. */
export function isIdWord(w: string): boolean {
  if (ID_FUNCTION_WORDS.has(w) || ID_HINT_WORDS.has(w)) return true;
  return (w.length >= 5 && w.endsWith('nya')) || (w.length >= 6 && w.endsWith('kan'));
}
