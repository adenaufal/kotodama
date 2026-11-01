// Rules for any language: dashes, doubled !! and ??, emoji, hashtags,
// staccato fragments, three-item lists, and the voice's "Never say" list.

import { B, E, reHits, type Hit, type NeverSwitch, type ScanContext, type SlopRule } from './rule';
import { emojiRuns, sentenceSpans, words } from './text';

// ---------------------------------------------------------------- dashes

/** A dash between two numbers ("2020-2025" written with an en dash) is a range, not punctuation. */
function isRange(prose: string, start: number, end: number): boolean {
  let a = start;
  while (a > 0 && prose[a - 1] === ' ') a--;
  let b = end;
  while (b < prose.length && prose[b] === ' ') b++;
  return /\p{N}/u.test(prose[a - 1] ?? '') && /\p{N}/u.test(prose[b] ?? '');
}

const DASH_CHARS = /[\u{2014}\u{2015}]+|\u{2013}+/gu;
// "--" standing in for an em dash: tight ("word--word") or spaced ("word -- word"). " --force" is not one.
const DOUBLE_HYPHEN = /(?<=[\p{L}\p{N}])--(?=[\p{L}\p{N}])|(?<=[\p{L}\p{N}.,!?)'"\u{2019}\u{201D}] )--(?= )/gu;
// " - " between words, only when the voice bans dashes outright.
const SPACED_HYPHEN = /(?<=[\p{L}\p{N}.,!?)'"\u{2019}\u{201D}] )-(?= [\p{L}\p{N}('"\u{2018}\u{201C}])/gu;

function dashHits(ctx: ScanContext): Hit[] {
  const { prose } = ctx;
  const all = ctx.never.dash;
  const hits: Hit[] = [];
  for (const h of reHits(DASH_CHARS, prose)) {
    if (!all && isRange(prose, h.start, h.end)) continue;
    hits.push({ ...h, label: prose[h.start] === '\u{2013}' ? 'en dash' : 'em dash' });
  }
  for (const h of reHits(DOUBLE_HYPHEN, prose)) {
    if (!isRange(prose, h.start, h.end)) hits.push({ ...h, label: 'em dash' });
  }
  if (all) {
    for (const h of reHits(SPACED_HYPHEN, prose)) {
      if (!isRange(prose, h.start, h.end)) hits.push({ ...h, label: 'em dash' });
    }
  }
  return hits.sort((a, b) => a.start - b.start);
}

// ---------------------------------------------------------------- structure

const ONLY_NO_QUESTION = /[.!][\s"')\]\u{201D}\u{2019}]*$/u;

/** "No meetings. No Slack. Just results." Three short fragments in a row, parallel or one or two words each. */
function staccatoHits(ctx: ScanContext): Hit[] {
  const { prose } = ctx;
  const ss = sentenceSpans(prose);
  const hits: Hit[] = [];
  for (let i = 0; i + 2 < ss.length; i++) {
    const trio = ss.slice(i, i + 3);
    const texts = trio.map((s) => prose.slice(s.start, s.end).replace(/[\s\p{Extended_Pictographic}\u{FE0F}\u{200D}]+$/u, ''));
    const ws = texts.map((t) => words(t));
    if (ws.some((w) => w.length < 1 || w.length > 4)) continue;
    // The first two end in . or !; the third may also end the reply bare. None is a question.
    if (!ONLY_NO_QUESTION.test(texts[0]) || !ONLY_NO_QUESTION.test(texts[1]) || /\?[\s"')\]]*$/u.test(texts[2])) continue;
    const short = ws.every((w) => w.length <= 2);
    const parallel = ws[0][0] === ws[1][0];
    if (!short && !parallel) continue;
    hits.push({ start: trio[0].start, end: trio[2].end });
    i += 2;
  }
  return hits;
}

const ITEM = "\\p{L}[\\p{L}\\p{N}'\\u{2019}-]*(?:[ \\t]+\\p{L}[\\p{L}\\p{N}'\\u{2019}-]*){0,2}";
const LIST_RE = new RegExp(
  `(?<![\\p{L}\\p{N}'\\u{2019}-])(${ITEM}),[ \\t]+(${ITEM}),?[ \\t]+(?:and|or|dan|atau|&)[ \\t]+(${ITEM})(?![\\p{L}\\p{N}'\\u{2019}-])`,
  'gu',
);

/** A word with a capital (a name, most likely), not counting the first word of a sentence or "I". */
function capitalised(item: string, skipFirst: boolean): boolean {
  return item
    .split(/[ \t]+/u)
    .slice(skipFirst ? 1 : 0)
    .some((w) => w[0] !== w[0].toLowerCase() && !/^I(?:['\u{2019}]\p{L}+)?$/u.test(w));
}

/**
 * Exactly three short items: "fast, cheap, and reliable". Lists of names
 * ("React, Vue and Svelte") and numbers are left alone, as are longer lists.
 */
function threeListHits(ctx: ScanContext): Hit[] {
  const { prose } = ctx;
  const hits: Hit[] = [];
  for (const m of prose.matchAll(LIST_RE)) {
    const start = m.index;
    const before = prose.slice(0, start);
    if (/,[ \t]*$/u.test(before)) continue;
    const items = [m[1], m[2], m[3]];
    if (items.some((it) => /\p{N}/u.test(it))) continue;
    const sentenceStart = /(?:^|[.!?\n])\s*$/u.test(before);
    if (capitalised(items[0], sentenceStart) || capitalised(items[1], false) || capitalised(items[2], false)) continue;
    hits.push({ start, end: start + m[0].length });
  }
  return hits;
}

// ---------------------------------------------------------------- rules

export const COMMON_RULES: SlopRule[] = [
  {
    id: 'any.punct.dash',
    lang: 'any',
    kind: 'punctuation',
    severity: 'hard',
    label: 'em dash',
    hint: 'Replace the dash with a comma, a period, a colon or parentheses. Write ranges as 2020-2025.',
    match: dashHits,
    never: 'dash',
  },
  {
    id: 'any.punct.doubled',
    lang: 'any',
    kind: 'punctuation',
    severity: 'soft',
    label: 'doubled "!!"',
    hint: 'Use a single ! or ?.',
    match: (ctx) =>
      reHits(/[!?]*(?:!!|\?\?)[!?]*/gu, ctx.prose).map((h) => ({
        ...h,
        label: ctx.prose.slice(h.start, h.end).includes('!!') ? 'doubled "!!"' : 'doubled "??"',
      })),
  },
  {
    id: 'any.emoji',
    lang: 'any',
    kind: 'punctuation',
    severity: 'soft',
    label: 'emoji',
    hint: 'Drop the emoji unless the voice really uses them.',
    neverHint: 'This voice never uses emoji. Remove it.',
    match: (ctx) => emojiRuns(ctx.prose),
    never: 'emoji',
  },
  {
    id: 'any.hashtag',
    lang: 'any',
    kind: 'punctuation',
    severity: 'soft',
    label: 'hashtag',
    hint: 'Drop the hashtag; replies rarely need one.',
    neverHint: 'This voice never uses hashtags. Remove it, or say the word plainly.',
    match: /(?<![\p{L}\p{N}_&#])#(?=[\p{N}_]*\p{L})[\p{L}\p{N}_]+/gu,
    never: 'hashtags',
  },
  {
    id: 'any.structure.staccato',
    lang: 'any',
    kind: 'structure',
    severity: 'soft',
    label: 'staccato fragments',
    hint: 'Merge the "No X. No Y. Just Z." fragments into one plain sentence.',
    match: staccatoHits,
  },
  {
    id: 'any.structure.three',
    lang: 'any',
    kind: 'structure',
    severity: 'soft',
    label: 'three-item list',
    hint: 'List as many items as there really are; two or four is fine. Cut filler items.',
    match: threeListHits,
    strictOnly: true,
  },
];

// ---------------------------------------------------------------- never say

export interface NeverSay {
  never: Record<NeverSwitch, boolean>;
  /** Literal phrases, as the user typed them. */
  phrases: string[];
}

function neverSwitch(entry: string): NeverSwitch | null {
  if (/^(?:[\u{2014}\u{2013}]+|--)$/u.test(entry)) return 'dash';
  const key = entry.toLowerCase().replace(/[\s_-]+/g, '');
  if (/^(?:emojis?|emoticons?)$/.test(key)) return 'emoji';
  if (/^#?hashtags?$/.test(key)) return 'hashtags';
  if (/^(?:em|en)?dash(?:es)?$/.test(key)) return 'dash';
  return null;
}

/** Splits the voice's "Never say" list into the special switches and literal phrases. */
export function parseNeverSay(entries: readonly string[] = []): NeverSay {
  const never: Record<NeverSwitch, boolean> = { emoji: false, hashtags: false, dash: false };
  const phrases: string[] = [];
  for (const raw of entries) {
    const entry = raw.trim();
    if (!entry) continue;
    const sw = neverSwitch(entry);
    if (sw) never[sw] = true;
    else phrases.push(entry);
  }
  return { never, phrases };
}

const EDGE_PUNCT =
  /^["'\u{201C}\u{201D}\u{2018}\u{2019}(\[]+|["'\u{201C}\u{201D}\u{2018}\u{2019})\].,!?;:\u{2026}]+$/gu;

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * A "Never say" phrase as a regex. Case, apostrophe style, and space or hyphen
 * between words don't matter ("game changer" catches "game-changer"); edge
 * punctuation is dropped, so "Great point!" also catches "Great point.".
 */
export function phraseRe(entry: string): RegExp | null {
  const core = entry.replace(EDGE_PUNCT, '') || entry;
  const parts = core
    .split(/[\s-]+/u)
    .filter(Boolean)
    .map((p) => escapeRe(p).replace(/['\u{2019}]/gu, "['\\u{2019}]"));
  if (!parts.length) return null;
  const head = /^[\p{L}\p{N}]/u.test(core) ? B : '';
  const tail = /[\p{L}\p{N}]$/u.test(core) ? E : '';
  return new RegExp(`${head}${parts.join('[\\s-]*')}${tail}`, 'giu');
}

function slug(entry: string): string {
  return entry
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '');
}

/** One hard rule per literal "Never say" phrase. */
export function neverSayRules(phrases: readonly string[]): SlopRule[] {
  const ids = new Set<string>();
  const rules: SlopRule[] = [];
  phrases.forEach((entry, i) => {
    const match = phraseRe(entry);
    if (!match) return;
    let id = `voice.never.${slug(entry) || i + 1}`;
    if (ids.has(id)) id = `${id}-${i + 1}`;
    ids.add(id);
    rules.push({
      id,
      lang: 'any',
      kind: 'phrase',
      severity: 'hard',
      label: `"${entry}"`,
      hint: `This voice never says "${entry}". Rephrase without it.`,
      match,
    });
  });
  return rules;
}
