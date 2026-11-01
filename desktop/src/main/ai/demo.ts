// The offline demo AI (KOTODAMA_DEMO=1). It stands in for the provider call
// only: it answers each request from its structured cue with canned JSON, so
// parsing, quote checks and the anti-slop pass run exactly as they do live.
// No network, ever: images aren't fetched and nothing counts as a request.
// Each call waits a fixed, input-derived 250-1200 ms (a whole draft, rewrite
// included, stays within 1.2 s) and stops at once on abort.

import { randomUUID } from 'node:crypto';
import { abortError, throwIfAborted } from './errors';
import { DEMO_SCRIPTS, DEMO_VOICE, GENERIC_SAMPLE, GENERIC_SCRIPTS, type DemoDraft, type DemoScript } from './demo-scripts';
import type { ImageSlot, ThreadPost, ThreadView } from './thread';
import type { AiDeps, CompleteFn, DemoCue, ImageLoader, SlopKit, VoiceLike } from './types';

export type Wait = (ms: number, signal?: AbortSignal) => Promise<void>;

export const sleep: Wait = (ms, signal) =>
  new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(abortError());
    const onAbort = () => {
      clearTimeout(timer);
      reject(abortError());
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });

const LATENCY: Record<DemoCue['task'], [number, number]> = {
  test: [600, 800],
  read: [900, 1150],
  draft: [700, 850],
  rewrite: [250, 350],
  sample: [650, 850],
  voice: [900, 1200],
};

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
  return h;
}

function cueText(cue: DemoCue): string {
  switch (cue.task) {
    case 'read':
    case 'draft':
      return cue.view.focal.text;
    case 'rewrite':
      return cue.items.map((i) => i.text).join('\n');
    case 'sample':
      return cue.sample;
    case 'voice':
      return cue.posts.join('\n');
    default:
      return '';
  }
}

/** Simulated latency for one call: fixed per input, within the task's range. */
export function demoLatency(cue: DemoCue | undefined): number {
  const [lo, hi] = LATENCY[cue?.task ?? 'test'];
  return lo + (hash(cue ? cueText(cue) : '') % (hi - lo + 1));
}

const norm = (s: string) => s.replace(/\s+/g, ' ').trim().toLowerCase();

const CLEAN_FOR_SLOP = new Map<string, string>();
for (const script of [...DEMO_SCRIPTS, GENERIC_SCRIPTS.en, GENERIC_SCRIPTS.id]) {
  for (const d of [...script.drafts, ...script.more]) if (d.slop) CLEAN_FOR_SLOP.set(norm(d.slop), d.text);
}

function scriptFor(text: string, lang: string | undefined, slop: SlopKit): DemoScript {
  const known = DEMO_SCRIPTS.find((s) => s.match.test(text));
  if (known) return known;
  const id = lang === 'in' || lang === 'id' || (!lang && slop.detectLang(text) === 'id');
  return GENERIC_SCRIPTS[id ? 'id' : 'en'];
}

/** The post's opening words, as an exact substring: the generic script's quote. */
function openingWords(text: string): string {
  const firstClause = text.split(/[.!?:;\n]/u)[0] ?? '';
  const m = /^\s*(?:@\w+\s+)*(\S+(?:\s+\S+){0,7})/u.exec(firstClause);
  return m ? m[1].replace(/[,\s]+$/u, '') : '';
}

function imageNote(script: DemoScript, slot: ImageSlot, first: boolean): { title: string; body: string } {
  if (first && script.image) return script.image;
  const what = slot.kind === 'photo' ? 'image' : slot.kind === 'video' ? 'video' : 'GIF';
  return slot.alt
    ? { title: `The ${what}`, body: `Shows ${slot.alt.replace(/^(?:image|photo|screenshot)\s*:\s*/i, '').slice(0, 110)}` }
    : { title: `The ${what}`, body: `A ${what} attached to ${slot.ref}. It goes with the text, not against it.` };
}

function demoReading(view: ThreadView, attached: ImageSlot[], slop: SlopKit): object {
  const focal = view.focal;
  const script = scriptFor(focal.text, focal.lang, slop);
  const parent: ThreadPost | undefined = [...view.posts].reverse().find((p) => p.role === 'earlier');
  const notes: object[] = [];
  for (const n of script.notes) {
    if (n.kind === 'parent') {
      if (parent?.mine) notes.push({ kind: 'post', post: parent.ref, title: n.title, body: n.body });
      continue;
    }
    const quote = n.quote ?? openingWords(focal.text);
    if (quote) notes.push({ kind: 'text', post: focal.ref, quote, title: n.title, body: n.body });
  }
  attached.forEach((slot, i) => notes.push({ kind: 'image', image: slot.n, ...imageNote(script, slot, i === 0) }));
  const gist = script.gist || focal.text.split(/(?<=[.!?])\s/u)[0].slice(0, 160);
  return { gist, tone: script.tone, language: script.lang, notes };
}

function noteFor(d: DemoDraft, intent: string): string {
  return d.noteIf && d.noteIf.intent.test(intent) ? d.noteIf.note : d.note;
}

function demoDrafts(cue: Extract<DemoCue, { task: 'draft' }>, slop: SlopKit): object {
  const script = scriptFor(cue.view.focal.text, cue.view.focal.lang, slop);
  const intent = cue.request.intent ?? '';
  if (cue.count > 1) return { drafts: script.drafts.slice(0, cue.count).map((d) => ({ text: d.slop ?? d.text, note: noteFor(d, intent) })) };
  // Rewrite one: the first canned draft the user doesn't have yet.
  const have = new Set(cue.avoid.map(norm));
  const pool = [...script.more, ...script.drafts];
  const pick = pool.find((d) => !have.has(norm(d.text)) && !(d.slop && have.has(norm(d.slop)))) ?? script.more[0] ?? script.drafts[0];
  return { drafts: [{ text: pick.slop ?? pick.text, note: noteFor(pick, intent) }] };
}

function demoRewrite(cue: Extract<DemoCue, { task: 'rewrite' }>, slop: SlopKit): object {
  return {
    drafts: cue.items.map((item) => ({ id: item.id, text: CLEAN_FOR_SLOP.get(norm(item.text)) ?? slop.autofix(item.text).text })),
  };
}

function sampleLang(voice: VoiceLike, script: DemoScript): 'en' | 'id' {
  if (voice.language === 'en') return 'en';
  if (voice.language === 'id' || voice.language === 'mixed') return 'id';
  return script.lang;
}

function demoSample(cue: Extract<DemoCue, { task: 'sample' }>, slop: SlopKit): object {
  const script = scriptFor(cue.sample, undefined, slop);
  const sample = (script.sample ?? GENERIC_SAMPLE)[sampleLang(cue.voice, script)];
  return { text: sample.text, highlight: sample.highlight };
}

function demoAnswer(cue: DemoCue | undefined, slop: SlopKit): string {
  switch (cue?.task) {
    case 'read':
      return JSON.stringify(demoReading(cue.view, cue.attached, slop));
    case 'draft':
      return JSON.stringify(demoDrafts(cue, slop));
    case 'rewrite':
      return JSON.stringify(demoRewrite(cue, slop));
    case 'sample':
      return JSON.stringify(demoSample(cue, slop));
    case 'voice':
      // No example picks: the pipeline takes the posts closest to the median length.
      return JSON.stringify({ ...DEMO_VOICE, examples: [] });
    default:
      return 'OK';
  }
}

export function demoComplete(slop: SlopKit, wait: Wait = sleep): CompleteFn {
  return async (req) => {
    await wait(demoLatency(req.cue), req.signal);
    throwIfAborted(req.signal);
    return { text: demoAnswer(req.cue, slop), model: req.model };
  };
}

/** Demo posts point at placeholder images that are never fetched. */
export const demoLoadImage: ImageLoader = async (_url, signal) => {
  throwIfAborted(signal);
  return { mediaType: 'image/jpeg', data: '' };
};

export function demoDeps(slop: SlopKit, wait: Wait = sleep): AiDeps {
  return { complete: demoComplete(slop, wait), loadImage: demoLoadImage, slop, newId: () => randomUUID() };
}
