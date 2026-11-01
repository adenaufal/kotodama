// Shared test fixtures for the AI folder: a fake anti-slop scanner, a fake
// provider call that records what it was sent, and Rara's conversation from
// the prototype. Not imported by app code.

import type { SlopFinding } from '@shared/antislop';
import type { Conversation, Post, Voice } from '@shared/types';
import type { AiConfig } from './config';
import type { AiDeps, CompleteFn, CompleteRequest, ImageLoader, SlopKit } from './types';

export interface FakeRule {
  ruleId: string;
  label: string;
  pattern: RegExp;
  severity: 'hard' | 'soft';
  /** What autofix puts in place of a match. Rules without one aren't mechanical. */
  fix?: string;
}

/** A scanner with exactly the rules a test gives it. Records every scanned text. */
export function fakeSlop(rules: FakeRule[] = []): SlopKit & { scanned: string[] } {
  const scanned: string[] = [];
  const find = (text: string): SlopFinding[] =>
    rules.flatMap((r) =>
      [...text.matchAll(new RegExp(r.pattern.source, r.pattern.flags.includes('g') ? r.pattern.flags : `${r.pattern.flags}g`))].map((m) => ({
        ruleId: r.ruleId,
        label: r.label,
        hint: `fix ${r.label}`,
        severity: r.severity,
        lang: 'any' as const,
        start: m.index ?? 0,
        end: (m.index ?? 0) + m[0].length,
        match: m[0],
      })),
    );
  return {
    scanned,
    detectLang: (text) => (/\b(?:yang|nggak|bisa|gue|lo|kok|udah)\b/i.test(text) ? 'id' : 'en'),
    scanSlop: (text) => {
      scanned.push(text);
      return find(text);
    },
    needsRewrite: (findings) => findings.some((f) => f.severity === 'hard'),
    autofix: (text) => {
      let out = text;
      const fixed: SlopFinding[] = [];
      for (const r of rules) {
        if (r.fix === undefined) continue;
        const before = out;
        out = out.replace(new RegExp(r.pattern.source, `${r.pattern.flags.replace('g', '')}g`), r.fix);
        if (out !== before) fixed.push(...find(before).filter((f) => f.ruleId === r.ruleId));
      }
      return { text: out, fixed };
    },
    promptRules: (lang, level) => `ANTI-SLOP RULES (${lang}, ${level})`,
    rewriteBrief: (findings) => findings.map((f) => `- ${f.label}: ${f.hint}`).join('\n'),
    toMarks: (findings) => {
      const seen = new Set<string>();
      return findings.flatMap((f) => (seen.has(`${f.ruleId}:${f.label}`) ? [] : (seen.add(`${f.ruleId}:${f.label}`), [{ ruleId: f.ruleId, label: f.label }])));
    },
  };
}

export type Answer = string | Error | ((req: CompleteRequest) => string);

/** A provider call that answers from a queue and records every request. */
export function fakeComplete(answers: Answer[]): CompleteFn & { calls: CompleteRequest[] } {
  const calls: CompleteRequest[] = [];
  const fn = async (req: CompleteRequest) => {
    calls.push(req);
    const next = answers.length > 1 ? answers.shift()! : answers[0];
    if (next === undefined) throw new Error('fakeComplete: no answer queued');
    if (next instanceof Error) throw next;
    return { text: typeof next === 'function' ? next(req) : next, model: req.model };
  };
  return Object.assign(fn, { calls });
}

export const okImage: ImageLoader = async () => ({ mediaType: 'image/jpeg', data: 'AAAA' });
export const failingImage: ImageLoader = async () => {
  throw new Error('HTTP 404');
};

let ids = 0;
export function deps(complete: CompleteFn, over: Partial<AiDeps> = {}): AiDeps {
  return { complete, loadImage: okImage, slop: fakeSlop(), newId: () => `id-${++ids}`, ...over };
}

export function config(over: Partial<AiConfig> = {}): AiConfig {
  return { provider: 'claude', apiKey: 'sk-ant-test-key-123456', writingModel: 'claude-sonnet-5-5', readingModel: 'claude-haiku-5-5', antiSlop: 'strict', ...over };
}

export const NOW = Date.parse('2026-10-31T10:00:00Z');

export function post(over: Partial<Post> & { id: string }): Post {
  return {
    url: `https://x.com/someone/status/${over.id}`,
    author: { id: 'u-rara', handle: 'rarabuilds', name: 'Rara Prameswari' },
    text: '',
    lang: 'en',
    createdAt: new Date(NOW - 12 * 60e3).toISOString(),
    metrics: { replies: 18, reposts: 42, likes: 310, quotes: 7 },
    media: [],
    links: [],
    mentions: [],
    capturedAt: new Date(NOW).toISOString(),
    sources: [{ kind: 'post' }],
    ...over,
  };
}

export const RARA_TEXT =
  "AI reply tools keep failing for one boring reason: they read the post, not the conversation. Here's what that looks like in the wild.";

export function raraConversation(over: Partial<Post> = {}): Conversation {
  return {
    focal: post({
      id: '1985100000000000101',
      text: RARA_TEXT,
      inReplyTo: { id: '1985099000000000002', handle: 'bimawks' },
      media: [{ kind: 'photo', url: 'https://pbs.twimg.com/media/Gabc123.jpg', alt: 'Screenshot: a generic reply four seconds later' }],
      ...over,
    }),
    ancestors: [
      post({ id: '1985099000000000001', text: 'Spent the weekend running six AI reply tools on my own timeline. Notes below.' }),
      post({
        id: '1985099000000000002',
        author: { id: 'u-bima', handle: 'bimawks', name: 'Bima Wicaksana' },
        text: 'Curious which one handled threads. Mine kept answering the last post as if the rest never happened.',
        inReplyTo: { id: '1985099000000000001', handle: 'rarabuilds' },
      }),
    ],
    authorThread: [],
    complete: true,
  };
}

export const VOICE: Voice = {
  id: 'voice-builder',
  name: 'Builder voice',
  description: 'Indie builder. Writes short, dry, specific replies.',
  language: 'match',
  tone: { formality: 30, humor: 45, technical: 60, empathy: 55, energy: 40, authenticity: 85 },
  leanOn: ['what worked for us', 'small thing:'],
  neverSay: ['Great point!', 'game-changer', 'emoji'],
  examples: ['We tried Tauri first. Less RAM, but WebView2 quirks cost us two weeks.'],
  isDefault: true,
  uses: 0,
  createdAt: new Date(NOW).toISOString(),
  updatedAt: new Date(NOW).toISOString(),
};

/** The text of the last text part of a request: the thread block and the ask. */
export function promptText(req: CompleteRequest): string {
  return req.parts.filter((p) => p.type === 'text').map((p) => (p.type === 'text' ? p.text : '')).join('\n');
}
