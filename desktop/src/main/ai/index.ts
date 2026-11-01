// AI pipeline: reading the conversation, drafting replies, the anti-slop pass,
// voice samples and voice learning. Runs in the main process only; API keys
// never reach the renderer.
//
// Core code (main/app.ts) uses exactly this surface. Each step runs with the
// dependencies depsFor() picks: the live provider call and image fetcher, or
// the offline demo. Tests call the *With functions with their own.

import type { NewVoice, TrySampleResult } from '@shared/ipc';
import type { Conversation, Draft, Post, VoiceProposal, XAccount } from '@shared/types';
import type { AiConfig, DraftInput, ReadingResult } from './config';
import { depsFor } from './deps';
import { draftRepliesWith, redraftOneWith, trySampleWith } from './drafting';
import { AiError, isAbortError, toAiError, type AiErrorKind } from './errors';
import { testKeyWith } from './key';
import { readWith } from './reading';
import { proposeVoiceWith } from './voice';

export { AiError } from './errors';
export type { AiErrorKind } from './errors';
export type { AiConfig, DraftInput, ReadingResult } from './config';

/** Failures leave as an AiError the UI can act on, or as the caller's own abort. */
async function guard<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (isAbortError(error)) throw error;
    if (!(error instanceof AiError)) console.error('[ai]', error);
    throw toAiError(error);
  }
}

/** One tiny request to check the key and model. */
export async function testKey(config: AiConfig, model?: string): Promise<{ ok: true; model: string } | { ok: false; error: string; kind: AiErrorKind }> {
  return testKeyWith(depsFor(config), config, model);
}

/** Read the thread and up to 4 images with the reading model. Never throws for image failures. */
export async function readConversation(config: AiConfig, conversation: Conversation, viewer?: XAccount): Promise<ReadingResult> {
  return guard(() => readWith(depsFor(config), config, conversation, viewer));
}

/** Three drafts, each through the anti-slop check unless config.antiSlop is 'off'. */
export async function draftReplies(config: AiConfig, input: DraftInput): Promise<{ drafts: Draft[]; model: string }> {
  return guard(() => draftRepliesWith(depsFor(config), config, input));
}

/** Replace one draft, different from the ones in `avoid`. */
export async function redraftOne(config: AiConfig, input: DraftInput & { avoid: string[] }): Promise<Draft> {
  return guard(() => redraftOneWith(depsFor(config), config, input));
}

/** Voices screen "Try it": one sample reply with an unsaved voice. */
export async function trySample(config: AiConfig, voice: NewVoice, sample: string): Promise<TrySampleResult> {
  return guard(() => trySampleWith(depsFor(config), config, voice, sample));
}

/** "Learn from my posts": propose a voice from the user's own posts. */
export async function proposeVoice(config: AiConfig, posts: Post[], account: XAccount): Promise<VoiceProposal> {
  return guard(() => proposeVoiceWith(depsFor(config), config, posts, account));
}
