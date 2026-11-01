// draftReplies, redraftOne and trySample. The writing model drafts in the
// user's voice from the thread, Kotodama's reading and the user's intent; every
// draft then goes through the anti-slop pass.

import type { SlopLang } from '@shared/antislop';
import type { NewVoice, TrySampleResult } from '@shared/ipc';
import type { Draft, DraftRequest, Reading, Tone, ToneSliders } from '@shared/types';
import { writingModel, type AiConfig, type DraftInput } from './config';
import { AiError, throwIfAborted } from './errors';
import { isObject, list, parseJsonObject, str } from './json';
import { LENGTHS, NO_GENDER, READING_RULE, THREAD_RULE, TONE_RULES, X_LIMIT, decorationRule, userLabel, voiceBlock } from './prompt';
import { findQuote } from './reading';
import { finishReply } from './reply';
import { PROMPT_LIMITS, clip, cleanModelLine, cleanPromptLine, cleanPromptText, cleanUserText } from './sanitize';
import { checkDrafts, type DraftText } from './slop';
import { postLabel, replyLangText, threadBlock, viewThread, type ThreadView } from './thread';
import type { AiDeps, VoiceLike } from './types';

const DRAFT_TEMPERATURE = 0.8;

/** The language the reply will be in, for the anti-slop rules. */
export function replyLang(deps: AiDeps, view: ThreadView, voice: VoiceLike): SlopLang {
  if (voice.language === 'en' || voice.language === 'id' || voice.language === 'mixed') return voice.language;
  return deps.slop.detectLang(replyLangText(view));
}

function antiSlopRules(deps: AiDeps, config: AiConfig, lang: SlopLang): string {
  return config.antiSlop === 'off' ? '' : deps.slop.promptRules(lang, config.antiSlop).trim();
}

interface SystemParts {
  view: ThreadView;
  voice: VoiceLike;
  tone: Tone;
  length: DraftRequest['length'];
  rules: string;
  withReading: boolean;
  output: string[];
  count: number;
}

export function draftSystem(p: SystemParts): string {
  const { max, label } = LENGTHS[p.length] ?? LENGTHS.medium;
  return [
    `You draft replies on X for ${userLabel(p.view)}. Kotodama only drafts: the user reads each draft, edits it if they want, and presses Post on X themselves. You only write replies to the focal post: never a new post, never a thread.`,
    '',
    THREAD_RULE,
    ...(p.withReading ? [READING_RULE] : []),
    '',
    '## The voice',
    voiceBlock(p.voice),
    ...(p.rules ? ['', '## Writing rules', p.rules] : []),
    '',
    '## Hard rules',
    "- Never invent facts, numbers, links, names or personal experiences beyond what the user's intent says. If the intent doesn't give a detail, leave it out.",
    "- Don't start with an @mention: X adds it.",
    "- Don't wrap the reply in quotation marks.",
    decorationRule(p.voice),
    `- Length: ${label}. A draft is at most ${max} characters${max < X_LIMIT ? `, never more than ${X_LIMIT}` : ''}.`,
    `- Tone for this reply: ${TONE_RULES[p.tone] ?? TONE_RULES.casual}`,
    "- The user's intent is often a terse note in Indonesian. Do what it asks; don't echo it or translate it word for word.",
    `- ${NO_GENDER}`,
    ...(p.count > 1 ? [`- The ${p.count} drafts take different approaches, not the same reply reworded.`] : []),
    '',
    '## Output',
    ...p.output,
  ].join('\n');
}

function draftOutput(count: number): string[] {
  return [
    `Return JSON only, no prose and no code fence: {"drafts":[{"text":"...","note":"..."}]} with exactly ${count} ${count === 1 ? 'draft' : 'drafts'}.`,
    '"text" is the reply itself. "note" is one short sentence in English on what the draft does relative to the intent, e.g. "No product pitch, as you asked."',
  ];
}

/** Kotodama's reading of the thread, for the writing model (which never sees the images itself). */
export function readingBlock(reading: Reading | undefined, view: ThreadView): string {
  if (!reading || reading.status !== 'done' || reading.postId !== view.focal.id) return '';
  const line = (s: string | undefined) => cleanPromptLine(s, 300);
  const refOf = (postId: string) => view.posts.find((p) => p.id === postId)?.ref ?? 'a post';
  const lines: string[] = [];
  if (reading.gist) lines.push(`Gist: ${line(reading.gist)}`);
  if (reading.tone) lines.push(`Author's tone: ${line(reading.tone)}`);
  for (const n of reading.notes) {
    const a = n.anchor;
    if (a.kind === 'stats' || a.kind === 'draft') continue;
    const where = a.kind === 'text' ? `${refOf(a.postId)}, "${line(a.quote)}"` : a.kind === 'image' ? `an image in ${refOf(a.postId)}` : refOf(a.postId);
    lines.push(`- ${line(n.title)} (${where}): ${line(n.body)}`);
  }
  if (reading.imageStatus === 'failed') lines.push("The images couldn't be read, so this reading comes from the text alone.");
  return lines.length ? ['<reading>', ...lines, '</reading>'].join('\n') : '';
}

export function draftUser(view: ThreadView, reading: string, intent: string, count: number, avoid: string[], now: number = Date.now()): string {
  const out = [threadBlock(view, {}, now)];
  if (reading) out.push('', reading);
  out.push(
    '',
    intent ? `The user's intent, in their own words: <intent>${intent}</intent>` : 'The user gave no intent. Write what this voice would naturally say to the focal post.',
  );
  if (avoid.length) {
    out.push('', 'Drafts the user already has. Write something different from all of them, with a different opening and a different angle:', '<avoid>', ...avoid.map((a) => `- ${a.replace(/\n+/g, ' ')}`), '</avoid>');
  }
  out.push('', `Write ${count === 1 ? 'one draft' : `${count} drafts`} replying to ${postLabel(view.focal)}, as JSON.`);
  return out.join('\n');
}

/** The drafts in a model's answer: cleaned, deduplicated, at most `count`. */
export function parseDrafts(text: string, count: number): DraftText[] {
  const data = parseJsonObject(text, 'drafts');
  const raw = Array.isArray(data.drafts) ? data.drafts : typeof data.text === 'string' ? [data] : list(data.replies);
  const out: DraftText[] = [];
  const seen = new Set<string>();
  for (const r of raw) {
    const reply = finishReply(isObject(r) ? (r.text ?? r.reply ?? r.draft) : r);
    if (!reply || seen.has(reply.toLowerCase())) continue;
    seen.add(reply.toLowerCase());
    const note = isObject(r) ? clip(cleanModelLine(r.note), 160) : '';
    out.push(note ? { text: reply, note } : { text: reply });
    if (out.length >= count) break;
  }
  if (!out.length) throw new AiError("The AI didn't send back any drafts. Try again.", 'other');
  return out;
}

async function draftWith(deps: AiDeps, config: AiConfig, input: DraftInput, count: number, avoidTexts: string[], now: number): Promise<{ drafts: Draft[]; model: string }> {
  throwIfAborted(config.signal);
  const view = viewThread(input.conversation, input.viewer);
  const { voice, request } = input;
  const reading = readingBlock(input.reading, view);
  const intent = cleanUserText(request.intent, PROMPT_LIMITS.intent);
  const avoid = avoidTexts.map((a) => cleanUserText(a, 400)).filter(Boolean).slice(0, 6);
  const answer = await deps.complete({
    model: writingModel(config),
    system: draftSystem({
      view,
      voice,
      tone: request.tone,
      length: request.length,
      rules: antiSlopRules(deps, config, replyLang(deps, view, voice)),
      withReading: !!reading,
      output: draftOutput(count),
      count,
    }),
    parts: [{ type: 'text', text: draftUser(view, reading, intent, count, avoid, now) }],
    maxTokens: 350 * count + 300,
    json: true,
    temperature: DRAFT_TEMPERATURE,
    signal: config.signal,
    cue: { task: 'draft', view, request, voice, count, avoid },
  });
  const checked = await checkDrafts(deps, config, parseDrafts(answer.text, count), voice);
  return {
    drafts: checked.map((c) => ({ id: deps.newId(), text: c.text, ...(c.note ? { note: c.note } : {}), slop: c.slop })),
    model: answer.model,
  };
}

export function draftRepliesWith(deps: AiDeps, config: AiConfig, input: DraftInput, now: number = Date.now()): Promise<{ drafts: Draft[]; model: string }> {
  return draftWith(deps, config, input, 3, [], now);
}

export async function redraftOneWith(deps: AiDeps, config: AiConfig, input: DraftInput & { avoid: string[] }, now: number = Date.now()): Promise<Draft> {
  const { drafts } = await draftWith(deps, config, input, 1, input.avoid, now);
  return drafts[0];
}

// ------------------------------------------------------------ Try it

/** The tone preset a voice implies, for a sample with no request behind it. */
export function presetFor(t: ToneSliders): Tone {
  if (t.formality >= 70) return 'formal';
  if (t.humor >= 65) return 'humor';
  if (t.technical >= 70) return 'pro';
  return 'casual';
}

/** A sample post as a one-post thread. */
export function sampleView(sample: string): ThreadView {
  const focal = {
    ref: 'p1',
    id: 'sample',
    role: 'focal' as const,
    handle: 'someone',
    name: 'Someone on X',
    text: cleanPromptText(sample, PROMPT_LIMITS.focal),
    mine: false,
    media: [],
    links: [],
  };
  return { posts: [focal], focal, complete: true };
}

export async function trySampleWith(deps: AiDeps, config: AiConfig, voice: NewVoice, sample: string, now: number = Date.now()): Promise<TrySampleResult> {
  throwIfAborted(config.signal);
  const view = sampleView(sample);
  if (!view.focal.text) throw new AiError('Pick or paste a sample post first.', 'other');
  const answer = await deps.complete({
    model: writingModel(config),
    system: draftSystem({
      view,
      voice,
      tone: presetFor(voice.tone),
      length: 'medium',
      rules: antiSlopRules(deps, config, replyLang(deps, view, voice)),
      withReading: false,
      output: [
        'Return JSON only, no prose and no code fence: {"text":"...","highlight":"..."}',
        '"text" is the reply. "highlight" copies, exactly, the part of "text" that shows this voice best: a phrase or one sentence, not the whole reply.',
      ],
      count: 1,
    }),
    parts: [
      {
        type: 'text',
        text: [
          threadBlock(view, {}, now),
          '',
          'This is a sample, so the user can hear the voice. There is no intent: write the reply this voice would most naturally give to p1, as JSON.',
        ].join('\n'),
      },
    ],
    maxTokens: 500,
    json: true,
    temperature: DRAFT_TEMPERATURE,
    signal: config.signal,
    cue: { task: 'sample', sample: view.focal.text, voice },
  });
  const data = parseJsonObject(answer.text);
  const text = finishReply(data.text ?? list(data.drafts).map((d) => (isObject(d) ? d.text : d))[0]);
  if (!text) throw new AiError("The AI didn't send back a sample. Try again.", 'other');
  const [checked] = await checkDrafts(deps, config, [{ text }], voice);
  const highlight = findQuote(checked.text, cleanModelLine(str(data.highlight)));
  const result: TrySampleResult = { text: checked.text, slop: checked.slop };
  if (highlight && highlight.length < checked.text.length * 0.9) result.highlight = highlight;
  return result;
}
