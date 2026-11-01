// The shape of an anti-slop rule, and the small builders the rule tables use.

import type { SlopLang } from './index';
import { hasWordChars, lastSentence, leadEnd, sentenceSpans, type Register, type Span } from './text';

export type RuleKind = 'word' | 'phrase' | 'pattern' | 'punctuation' | 'structure';

/** "Never say" entries that switch a built-in rule to hard instead of matching literally. */
export type NeverSwitch = 'emoji' | 'hashtags' | 'dash';

export interface Hit extends Span {
  /** Overrides the rule's label for this hit ('en dash' on the dash rule, say). */
  label?: string;
}

export interface ScanContext {
  /** The reply as written. */
  text: string;
  /** Same length as `text`, with URLs and @mentions masked. Rules match on this. */
  prose: string;
  lang: SlopLang;
  level: 'light' | 'strict';
  /** Register of the reply read as Indonesian. */
  register: Register;
  /** Which special "Never say" entries are on. */
  never: Record<NeverSwitch, boolean>;
}

export interface SlopRule {
  /** e.g. 'en.vocab.delve'. */
  id: string;
  lang: 'en' | 'id' | 'any';
  kind: RuleKind;
  severity: 'hard' | 'soft';
  /** Short, plain English for the UI. */
  label: string;
  /** One line of rewrite guidance for a model. */
  hint: string;
  /** A RegExp with the g flag, run on the masked text, or a function returning spans. */
  match: RegExp | ((ctx: ScanContext) => Hit[]);
  /** Skipped at the 'light' level: soft rules that misfire most on short replies. */
  strictOnly?: boolean;
  /** The "Never say" switch that makes this rule hard. */
  never?: NeverSwitch;
  /** Hint used instead of `hint` while that switch is on. */
  neverHint?: string;
}

export function runRule(rule: SlopRule, ctx: ScanContext): Hit[] {
  return rule.match instanceof RegExp ? reHits(rule.match, ctx.prose) : rule.match(ctx);
}

/** Non-empty matches of a global regex, optionally filtered. */
export function reHits(re: RegExp, prose: string, accept?: (start: number, end: number) => boolean): Hit[] {
  const hits: Hit[] = [];
  for (const m of prose.matchAll(re)) {
    const start = m.index;
    const end = start + m[0].length;
    if (end > start && (!accept || accept(start, end))) hits.push({ start, end });
  }
  return hits;
}

/** Word boundaries that work for any script (\b only knows ASCII). */
export const B = '(?<![\\p{L}\\p{N}_])';
export const E = '(?![\\p{L}\\p{N}_])';
/** A straight or curly apostrophe. */
export const AP = "['\\u{2019}]";

/** Case-insensitive whole-word regex. A space in the source matches any run of whitespace. */
export function wordRe(source: string): RegExp {
  return new RegExp(`${B}(?:${source.replace(/ /g, '\\s+')})${E}`, 'giu');
}

/** Like wordRe, plus the Indonesian enclitics: "krusialnya", "ekosistem-nya", "merupakanlah". */
export function idWordRe(source: string): RegExp {
  return new RegExp(`${B}(?:${source.replace(/ /g, '\\s+')})(?:-?(?:nya|lah|kah|pun))?${E}`, 'giu');
}

/** One row of a word table: [key, regex source, label]. The label defaults to the quoted key. */
export type WordRow = [key: string, source: string, label?: string];

/** One soft rule per row, all sharing a family, kind and hint. */
export function wordRules(
  lang: 'en' | 'id',
  family: string,
  rows: WordRow[],
  hint: string,
  options: { kind?: RuleKind; strictOnly?: boolean } = {},
): SlopRule[] {
  const build = lang === 'id' ? idWordRe : wordRe;
  return rows.map(([key, source, label]) => ({
    id: `${lang}.${family}.${key}`,
    lang,
    kind: options.kind ?? 'word',
    severity: 'soft',
    label: label ?? `"${key}"`,
    hint,
    match: build(source),
    strictOnly: options.strictOnly,
  }));
}

export interface OpenerPattern {
  /** Anchored at the start of the sentence with ^, flags 'iu' (no g). */
  re: RegExp;
  /** Only counts when the sentence is nothing but the opener ("Keren banget!"). */
  whole?: boolean;
}

/**
 * Praise and chat openers at the start of the reply. Keeps going through
 * consecutive opener sentences ("Great question! Absolutely! ..."), one hit each.
 */
export function openerHits(ctx: ScanContext, patterns: OpenerPattern[]): Hit[] {
  const { prose } = ctx;
  const hits: Hit[] = [];
  let at = leadEnd(prose);
  for (const s of sentenceSpans(prose)) {
    if (s.end <= at) continue;
    const from = Math.max(at, s.start);
    const begin = from + leadEnd(prose.slice(from, s.end));
    const rest = prose.slice(begin, s.end);
    // The longest pattern wins, so "Absolutely love this!" is one opener, not "Absolutely".
    let best: { end: number; whole: boolean } | null = null;
    for (const p of patterns) {
      const m = p.re.exec(rest);
      if (!m || !m[0].trim()) continue;
      const stop = begin + m[0].length;
      const alone = !hasWordChars(prose.slice(stop, s.end));
      if (p.whole && !alone) continue;
      if (!best || stop > best.end) best = { end: stop, whole: alone };
    }
    if (!best) break;
    hits.push({ start: begin, end: best.end });
    if (!best.whole) break;
    at = s.end;
  }
  return hits;
}

/** The closing sentence, when all of it matches `re` (anchored ^...$, flags 'iu'). */
export function closingHits(ctx: ScanContext, re: RegExp): Hit[] {
  const s = lastSentence(ctx.prose);
  if (!s) return [];
  const begin = s.start + leadEnd(ctx.prose.slice(s.start, s.end));
  return begin < s.end && re.test(ctx.prose.slice(begin, s.end)) ? [{ start: begin, end: s.end }] : [];
}

/** A rule that only fires when the reply isn't in a formal Indonesian register. */
export function unlessFormal(re: RegExp): (ctx: ScanContext) => Hit[] {
  return (ctx) => (ctx.register === 'formal' ? [] : reHits(re, ctx.prose));
}
