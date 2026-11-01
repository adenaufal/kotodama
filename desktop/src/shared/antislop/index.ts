// Anti-slop check for drafted replies, in English and Indonesian.
//
// The rules come from the user's anti-slop-writing (EN) and anti-slop-writing-id
// (ID) skills, v4.1, calibrated for X replies of one to three sentences. They
// are editorial heuristics, not proof of AI authorship, and nothing here
// promises to beat an AI detector.
//
// scanSlop finds tells. A hard tell always calls for a rewrite; soft tells only
// count toward a per-level threshold (needsRewrite). autofix makes the
// mechanical fixes, promptRules goes into the drafting prompt, and rewriteBrief
// tells the rewrite pass what is left. Rules live in rules.en.ts, rules.id.ts
// and rules.common.ts.

import type { AntiSlopLevel, SlopMark } from '../types';
import { runRule, type NeverSwitch, type ScanContext, type SlopRule } from './rule';
import { COMMON_RULES, neverSayRules, parseNeverSay } from './rules.common';
import { EN_RULES } from './rules.en';
import { ID_RULES } from './rules.id';
import {
  EMOJI_SOURCE,
  EN_FUNCTION_WORDS,
  hasWordChars,
  idRegister,
  isIdWord,
  isUpper,
  leadEnd,
  maskNonProse,
  mentionsEnd,
  sentenceSpans,
  tailStart,
  words,
  type Span,
} from './text';

export type SlopLang = 'en' | 'id' | 'mixed';

export interface SlopFinding {
  ruleId: string;
  /** Short UI label, e.g. 'em dash', '"game-changer"', 'chat opener'. */
  label: string;
  /** One-line rewrite guidance for the model. */
  hint: string;
  /** 'hard' always triggers a rewrite; 'soft' only counts toward the threshold. */
  severity: 'hard' | 'soft';
  lang: 'en' | 'id' | 'any';
  start: number;
  end: number;
  /** The matched text. */
  match: string;
}

export interface ScanOptions {
  lang?: SlopLang;
  /** 'light' skips the noisiest soft rules (three-item lists, rhetorical Q&A, "hal ini"). Hard rules always run. */
  level?: Exclude<AntiSlopLevel, 'off'>;
  /** The voice's "Never say" list. "emoji", "hashtags" and "em dash" switch on those rules. */
  neverSay?: string[];
}

type Level = Exclude<AntiSlopLevel, 'off'>;

/** How many distinct soft rules make a draft need a rewrite. Any hard finding always does. */
export const SOFT_THRESHOLD: Readonly<Record<Level, number>> = { strict: 2, light: 3 };

const BUILT_IN: readonly SlopRule[] = [...COMMON_RULES, ...EN_RULES, ...ID_RULES];

/**
 * English, Indonesian or both, from function-word counts (slang included, plus
 * -nya and -kan words). 'mixed' when each language has at least two hits and a
 * quarter of the total. Text with no clues at all reads as English.
 */
export function detectLang(text: string): SlopLang {
  let en = 0;
  let id = 0;
  for (const w of words(maskNonProse(text))) {
    if (EN_FUNCTION_WORDS.has(w)) en += 1;
    else if (isIdWord(w)) id += 1;
  }
  if (en + id === 0) return 'en';
  if (en === id || (en >= 2 && id >= 2 && Math.min(en, id) / (en + id) >= 0.25)) return 'mixed';
  return id > en ? 'id' : 'en';
}

/**
 * Every tell in the text, in reading order. Soft rules run for the reply's
 * language (both for 'mixed'); hard rules run whatever the language, since a
 * chat artifact is one in any language. URLs and @mentions are never matched.
 */
export function scanSlop(text: string, options: ScanOptions = {}): SlopFinding[] {
  if (!text.trim()) return [];
  const lang = options.lang ?? detectLang(text);
  const level = options.level ?? 'strict';
  const { never, phrases } = parseNeverSay(options.neverSay);
  const prose = maskNonProse(text);
  const ctx: ScanContext = { text, prose, lang, level, register: idRegister(prose), never };
  const langs: ('en' | 'id')[] = lang === 'mixed' ? ['en', 'id'] : [lang];
  const findings: SlopFinding[] = [];
  for (const rule of [...BUILT_IN, ...neverSayRules(phrases)]) {
    if (rule.strictOnly && level === 'light') continue;
    if (rule.lang !== 'any' && rule.severity === 'soft' && !langs.includes(rule.lang)) continue;
    const switched = !!rule.never && never[rule.never];
    for (const hit of runRule(rule, ctx)) {
      findings.push({
        ruleId: rule.id,
        label: hit.label ?? rule.label,
        hint: (switched && rule.neverHint) || rule.hint,
        severity: switched ? 'hard' : rule.severity,
        lang: rule.lang,
        start: hit.start,
        end: hit.end,
        match: text.slice(hit.start, hit.end),
      });
    }
  }
  // Reading order. A soft finding on exactly the span of a hard one (a "Never say"
  // entry that is also a soft rule) adds nothing, so it goes.
  findings.sort((a, b) => a.start - b.start || a.end - b.end || rank(a) - rank(b));
  return findings.filter(
    (f, i) =>
      !findings.some(
        (g, j) => j !== i && g.start === f.start && g.end === f.end && (rank(g) < rank(f) || (g.ruleId === f.ruleId && j < i)),
      ),
  );
}

function rank(f: SlopFinding): number {
  return f.severity === 'hard' ? 0 : 1;
}

/** Strict: any hard finding, or 2+ distinct soft rules. Light: any hard finding, or 3+. */
export function needsRewrite(findings: SlopFinding[], level: Exclude<AntiSlopLevel, 'off'> = 'strict'): boolean {
  if (findings.some((f) => f.severity === 'hard')) return true;
  const soft = new Set(findings.filter((f) => f.severity === 'soft').map((f) => f.ruleId));
  return soft.size >= SOFT_THRESHOLD[level];
}

// ---------------------------------------------------------------- autofix

const OPENER_RULES = new Set(['en.chat.opener', 'id.chat.opener']);
const CLOSER_RULES = new Set(['en.chat.closer', 'id.chat.closer']);
/** What may follow an opener on its line before the next sentence: spaces and emoji. */
const OPENER_GAP = new RegExp(`[ \\t]*(?:${EMOJI_SOURCE}[ \\t]*)*\\s*`, 'uy');
/** Pronouns that start a full clause, so a dash before them reads better as a period. */
const CLAUSE_START = new Set(
  (
    "i i'm i've i'd i'll we we're we've we'd we'll you you're you've you'd you'll they they're they've they'd they'll " +
    "he he's she she's it it's that's there's nobody everyone everybody someone nothing everything " +
    'gue gua gw aku saya kita kami lo lu kamu dia mereka ini itu'
  ).split(' '),
);

/**
 * Mechanical fixes only: dashes, doubled !! and ??, a leading empty-praise
 * sentence (when what follows still stands alone, 20 characters or more),
 * trailing chat closers, and trailing hashtags or emoji when the voice bans
 * them. It never adds words or changes what the reply says. `fixed` holds the
 * findings it fixed, positioned in the original text.
 */
export function autofix(text: string, options: ScanOptions = {}): { text: string; fixed: SlopFinding[] } {
  const findings = scanSlop(text, options);
  if (!findings.length) return { text, fixed: [] };
  const { never } = parseNeverSay(options.neverSay);
  const prose = maskNonProse(text);

  // 1. Whole pieces come out: banned trailing decoration, closers, then openers.
  const ends = [...decorationCuts(prose, findings, never), ...closerCuts(prose, findings)];
  const openers = openerCuts(text, prose, findings, ends);
  const cuts = merge([...openers, ...ends]);
  const fixed = findings.filter((f) => cuts.some((c) => c.start <= f.start && f.end <= c.end));
  const cut = applyCuts(text, cuts);

  // 2. Dashes and doubled punctuation, judged on the text that is left.
  const shift = (p: number) => p - cuts.reduce((n, c) => n + (c.end <= p ? c.end - c.start : 0), 0);
  const cutProse = maskNonProse(cut);
  const caps = startsUpper(text);
  const marks = findings
    .filter((f) => f.ruleId === 'any.punct.dash' || f.ruleId === 'any.punct.doubled')
    .filter((f) => !cuts.some((c) => f.start < c.end && c.start < f.end))
    .map((f) => ({ f, start: shift(f.start), end: shift(f.end) }));
  const paired = new Set<Span>();
  for (const s of sentenceSpans(cutProse)) {
    const inside = marks.filter(
      (m) => m.f.ruleId === 'any.punct.dash' && m.start >= s.start && m.end <= s.end && interiorDash(cutProse, m),
    );
    if (inside.length === 2) inside.forEach((m) => paired.add(m));
  }
  const edits = marks
    .map((m) => ({
      f: m.f,
      ...(m.f.ruleId === 'any.punct.dash'
        ? dashEdit(cut, cutProse, m, caps, paired.has(m))
        : { start: m.start, end: m.end, insert: collapse(cut.slice(m.start, m.end)) }),
    }))
    .sort((a, b) => a.start - b.start);
  let out = '';
  let pos = 0;
  for (const e of edits) {
    if (e.start < pos) continue;
    out += cut.slice(pos, e.start) + e.insert;
    pos = e.end;
    fixed.push(e.f);
  }
  out += cut.slice(pos);
  if (!fixed.length) return { text, fixed: [] };

  // 3. Re-capitalise after a dropped opener, then tidy spaces.
  if (openers.length && isUpper(text[findings.find((f) => OPENER_RULES.has(f.ruleId))?.start ?? 0] ?? '')) {
    out = capitaliseLead(out);
  }
  return { text: tidy(out), fixed: [...new Set(fixed)].sort((a, b) => a.start - b.start) };
}

function decorationCuts(prose: string, findings: SlopFinding[], never: Record<NeverSwitch, boolean>): Span[] {
  if (!never.emoji && !never.hashtags) return [];
  const deco = findings.filter((f) => f.ruleId === 'any.emoji' || f.ruleId === 'any.hashtag').sort((a, b) => b.start - a.start);
  const run: SlopFinding[] = [];
  let edge = prose.length;
  for (const f of deco) {
    if (f.end > edge || prose.slice(f.end, edge).trim()) break;
    run.unshift(f);
    edge = f.start;
  }
  if (!run.length || !hasWordChars(prose.slice(0, edge))) return [];
  const tags = run.filter((f) => f.ruleId === 'any.hashtag');
  // A lone tag straight after a word may be part of the sentence ("I love #buildinpublic"): keep it.
  const dropTags = never.hashtags && !(tags.length === 1 && /[\p{L}\p{N}][ \t]*$/u.test(prose.slice(0, tags[0].start)));
  return run
    .filter((f) => (f.ruleId === 'any.hashtag' ? dropTags : never.emoji))
    .map((f) => ({ start: f.start, end: f.end }));
}

/** Trailing sentences that are nothing but a chat closer ("Hope this helps!"). One sentence always stays. */
function closerCuts(prose: string, findings: SlopFinding[]): Span[] {
  const closers = findings.filter((f) => CLOSER_RULES.has(f.ruleId));
  if (!closers.length) return [];
  const sentences = sentenceSpans(prose.slice(0, tailStart(prose)));
  const cuts: Span[] = [];
  for (let i = sentences.length - 1; i > 0; i--) {
    const s = sentences[i];
    const f = closers.find((c) => c.start >= s.start && c.end <= s.end);
    if (!f || hasWordChars(prose.slice(s.start, f.start)) || hasWordChars(prose.slice(f.end, s.end))) break;
    cuts.push({ start: sentences[i - 1].end, end: s.end });
  }
  return cuts;
}

/** Leading sentences that are nothing but an opener, while the rest still stands alone. */
function openerCuts(text: string, prose: string, findings: SlopFinding[], ends: Span[]): Span[] {
  const openers = findings.filter((f) => OPENER_RULES.has(f.ruleId));
  if (!openers.length) return [];
  const sentences = sentenceSpans(prose);
  const firstEnd = Math.min(text.length, ...ends.map((c) => c.start));
  const kept = applyCuts(text, merge(ends));
  const cuts: Span[] = [];
  let from = mentionsEnd(prose);
  for (const f of openers) {
    const s = sentences.find((x) => x.start <= f.start && f.start < x.end);
    if (!s || hasWordChars(prose.slice(from, f.start)) || hasWordChars(prose.slice(f.end, s.end))) break;
    OPENER_GAP.lastIndex = s.end;
    const to = s.end + (OPENER_GAP.exec(prose)?.[0].length ?? 0);
    if (to > firstEnd || kept.slice(to).trim().length < 20) break;
    cuts.push({ start: from, end: to });
    from = to;
  }
  return cuts;
}

function merge(spans: Span[]): Span[] {
  const out: Span[] = [];
  for (const s of [...spans].sort((a, b) => a.start - b.start)) {
    const last = out[out.length - 1];
    if (last && s.start <= last.end) last.end = Math.max(last.end, s.end);
    else out.push({ ...s });
  }
  return out;
}

function applyCuts(text: string, cuts: Span[]): string {
  let out = '';
  let pos = 0;
  for (const c of cuts) {
    out += text.slice(pos, c.start);
    pos = c.end;
  }
  return out + text.slice(pos);
}

/** The dash with the spaces around it, and the characters on either side ('\n' at an edge). */
function around(prose: string, d: Span) {
  let a = d.start;
  while (a > 0 && /[ \t]/u.test(prose[a - 1])) a--;
  let b = d.end;
  while (b < prose.length && /[ \t]/u.test(prose[b])) b++;
  return { a, b, left: a > 0 ? prose[a - 1] : '\n', right: b < prose.length ? prose[b] : '\n' };
}

function interiorDash(prose: string, d: Span): boolean {
  const { left, right } = around(prose, d);
  if (left === '\n' || right === '\n') return false;
  if (/\p{N}/u.test(left) && /\p{N}/u.test(right)) return false;
  return !/[.!?\u{2026}:;,(]/u.test(left) && !/[.,!?;:)\]\u{2026}]/u.test(right);
}

function dashEdit(text: string, prose: string, d: Span, caps: boolean, pair: boolean): Span & { insert: string } {
  const { a, b, left, right } = around(prose, d);
  if (/\p{N}/u.test(left) && /\p{N}/u.test(right)) return { start: a, end: b, insert: '-' };
  if (left === '\n') return { start: d.start, end: b, insert: '' };
  if (right === '\n') return { start: a, end: b, insert: '' };
  if (/[.!?\u{2026}]/u.test(left) && caps && /\p{Ll}/u.test(text[b])) {
    return { start: a, end: b + 1, insert: ` ${text[b].toUpperCase()}` };
  }
  if (/[.!?\u{2026}:;,(]/u.test(left)) return { start: a, end: b, insert: left === '(' ? '' : ' ' };
  if (/[.,!?;:)\]\u{2026}]/u.test(right)) return { start: a, end: b, insert: '' };
  // Two full clauses read better as two sentences: "We tried Tauri first. It saved RAM."
  if (!pair && CLAUSE_START.has(words(prose.slice(b, b + 24))[0] ?? '')) {
    const clause = prose.slice(0, a).replace(/^[\s\S]*[.!?\n]/u, '');
    if (words(clause).length >= 2) return { start: a, end: b + 1, insert: `. ${caps ? text[b].toUpperCase() : text[b]}` };
  }
  return { start: a, end: b, insert: ', ' };
}

function collapse(run: string): string {
  return run.includes('!') && run.includes('?') ? '?!' : run[0];
}

/** The reply writes in sentence case: its first letter is a capital. */
function startsUpper(text: string): boolean {
  const first = /\p{L}/u.exec(text.slice(leadEnd(maskNonProse(text))));
  return !!first && isUpper(first[0]);
}

function capitaliseLead(text: string): string {
  const at = leadEnd(maskNonProse(text));
  const word = /^\p{L}[\p{L}\p{N}'-]*/u.exec(text.slice(at))?.[0];
  // Leave words with their own inner capitals ("iPhone", "eBay") alone.
  if (!word || /\p{Lu}/u.test(word.slice(1))) return text;
  return text.slice(0, at) + word[0].toUpperCase() + text.slice(at + 1);
}

function tidy(text: string): string {
  return text
    .replace(/[ \t]{2,}/gu, ' ')
    .replace(/[ \t]+([,;]|[.!?](?![.!?]))(?=\s|$)/gu, '$1')
    .replace(/,(?:[ \t]*,)+/gu, ',')
    .replace(/,(?=[ \t]*[.!?](?:\s|$))/gu, '')
    .replace(/^[,;][ \t]*/u, '')
    .replace(/^[ \t]+|[ \t]+$/gmu, '')
    .replace(/\n{3,}/gu, '\n\n')
    .trim();
}

// ---------------------------------------------------------------- prompts

const SHARED_RULES = [
  "- Don't invent facts, numbers, links or personal experiences beyond what the user gave you.",
  "- Keep the user's intent and voice. No hashtags or emoji unless the voice uses them.",
];

const EN_PROMPT: Record<Level, string[]> = {
  strict: [
    '- No em dashes or en dashes. Use a period, comma, colon or parentheses.',
    '- Plain words over hype. Avoid crucial, pivotal, game-changer, seamless, robust, vibrant, tapestry, landscape, realm, delve, leverage, utilize, foster, underscore, showcase, navigate.',
    '- No "not just X, it\'s Y" and no "not only X but also Y". Say what it is.',
    '- No rule of three: list as many items as you really have.',
    '- Use contractions. Vary sentence length; no "No X. No Y. Just Z." fragments.',
    '- No chat artifacts or sycophancy: no "Great point!", "Absolutely!", "Love this!" or "Hope this helps".',
    '- No engagement bait ("Thoughts?", "Agree?", "Let me know in the comments"), no "Here\'s the thing:" or "Let that sink in", no "studies show" or "experts say".',
  ],
  light: [
    '- No em dashes or en dashes. Use a period, comma, colon or parentheses.',
    '- Plain words over hype (crucial, game-changer, seamless, delve, leverage, utilize).',
    '- No "not just X, it\'s Y". Use contractions.',
    '- No chat artifacts or sycophancy ("Great point!", "Absolutely!", "Hope this helps").',
    '- No engagement bait ("Thoughts?"), no "Let that sink in", no "studies show".',
  ],
};

const ID_PROMPT: Record<Level, string[]> = {
  strict: [
    '- No em dashes or en dashes. Use a period, comma, colon or parentheses.',
    '- Indonesian: pick the register first. X replies are informal (aku/gue, kamu/lo, nggak, udah) unless the voice is formal. Keep one register.',
    '- Particles (sih, kok, deh, dong, kan) only where someone would really say them. No quota.',
    '- No "Anda" in a casual reply.',
    '- Cut "adalah" and "merupakan" when the sentence works without them; turn "di mana" relative clauses into "yang" or a new sentence.',
    '- Prefer verbs to nominalisations: "mengevaluasi", not "melakukan evaluasi".',
    '- No translationese or buzzwords: krusial, signifikan, holistik, komprehensif, inovatif, lanskap, ekosistem, menavigasi, memanfaatkan, menyoroti, "di era digital ini", "tidak hanya ... tetapi juga", "Selain itu,", "Oleh karena itu,".',
    '- No empty praise openers ("Wah keren banget!", "Mantap sekali!"), no "Semoga bermanfaat", no tacked-on "Gimana menurut kalian?", no "menurut para ahli".',
  ],
  light: [
    '- No em dashes or en dashes. Use a period, comma, colon or parentheses.',
    '- Indonesian: X replies are informal (aku/gue, kamu/lo, nggak) unless the voice is formal. Keep one register; no "Anda" in a casual reply.',
    '- Cut "merupakan" and "di mana" relative clauses. Avoid buzzwords (krusial, signifikan, holistik, inovatif, "di era digital ini").',
    '- No empty praise openers ("Wah keren banget!"), no "Semoga bermanfaat", no "Gimana menurut kalian?".',
  ],
};

const MIXED_PROMPT: Record<Level, string[]> = {
  strict: [
    '- The reply may mix English and Indonesian. Code-switch the way the user does and keep their English terms.',
    '- No em dashes or en dashes. Use a period, comma, colon or parentheses.',
    '- Plain words over hype and buzzwords: crucial, game-changer, seamless, delve, leverage, utilize, krusial, signifikan, holistik, inovatif, memanfaatkan, menyoroti.',
    '- No "not just X, it\'s Y" or "tidak hanya ... tetapi juga". No rule of three.',
    '- Indonesian parts stay informal (aku/gue, kamu/lo, nggak) unless the voice is formal; no "Anda", "merupakan" or "di mana" relative clauses.',
    '- No chat openers or closers ("Great point!", "Wah keren banget!", "Hope this helps", "Semoga bermanfaat").',
    '- No engagement bait ("Thoughts?", "Gimana menurut kalian?"), no "Let that sink in", no "studies show" or "menurut para ahli".',
  ],
  light: [
    '- The reply may mix English and Indonesian. Code-switch the way the user does.',
    '- No em dashes or en dashes. Plain words over hype (crucial, game-changer, krusial, signifikan).',
    '- Indonesian parts stay informal unless the voice is formal; no "Anda".',
    '- No chat openers or closers ("Great point!", "Wah keren banget!", "Semoga bermanfaat"), no engagement bait.',
  ],
};

/** Compact writing rules for the drafting system prompt (English, under 1,800 characters). */
export function promptRules(lang: SlopLang, level: Exclude<AntiSlopLevel, 'off'> = 'strict'): string {
  const body = lang === 'en' ? EN_PROMPT[level] : lang === 'id' ? ID_PROMPT[level] : MIXED_PROMPT[level];
  return ['Writing rules for this reply:', ...body, ...SHARED_RULES].join('\n');
}

// ---------------------------------------------------------------- rewrite brief

function clip(match: string): string {
  const t = match.replace(/\s+/gu, ' ').trim();
  return t.length > 40 ? `${t.slice(0, 39)}\u{2026}` : t;
}

/** Instructions for the rewrite pass: each tell with its hint, and what must stay the same. */
export function rewriteBrief(findings: SlopFinding[]): string {
  if (!findings.length) return '';
  const groups = new Map<string, { f: SlopFinding; matches: string[]; count: number }>();
  const ordered = [...findings].sort((a, b) => rank(a) - rank(b) || a.start - b.start);
  for (const f of ordered) {
    const key = `${f.ruleId}:${f.label}`;
    const group = groups.get(key) ?? { f, matches: [], count: 0 };
    group.count += 1;
    const m = clip(f.match);
    if (m && !group.matches.includes(m) && group.matches.length < 3) group.matches.push(m);
    groups.set(key, group);
  }
  const lines = [...groups.values()].map(({ f, matches, count }) => {
    const shown = matches.filter((m) => `"${m.toLowerCase()}"` !== f.label.toLowerCase()).map((m) => `"${m}"`);
    if (count > 1) shown.push(`${count} times`);
    return `- ${f.label}${shown.length ? ` (${shown.join(', ')})` : ''}: ${f.hint}`;
  });
  return [
    'Revise only these spots in the draft:',
    ...lines,
    'Keep everything else as written: the meaning, the voice, the language mix and about the same length. Add no new facts, numbers, links, hashtags or emoji.',
  ].join('\n');
}

export function toMarks(findings: SlopFinding[]): SlopMark[] {
  const seen = new Set<string>();
  const marks: SlopMark[] = [];
  for (const f of findings) {
    const key = `${f.ruleId}:${f.label}`;
    if (seen.has(key)) continue;
    seen.add(key);
    marks.push({ ruleId: f.ruleId, label: f.label });
  }
  return marks;
}
