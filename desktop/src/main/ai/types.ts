// Plumbing shared inside the AI folder: the one provider call every step goes
// through, and the dependencies a step can be handed (tests swap any of them).

import type * as antislop from '@shared/antislop';
import type { DraftRequest, Voice } from '@shared/types';
import type { ImageSlot, ThreadView } from './thread';

/** One piece of a request: text, or an inline image (raw base64, no data: prefix). */
export type Part = { type: 'text'; text: string } | { type: 'image'; mediaType: string; data: string };

export interface CompleteRequest {
  model: string;
  system: string;
  parts: Part[];
  maxTokens: number;
  json?: boolean;
  signal?: AbortSignal;
  /** Never sent to Claude, nor to OpenAI's gpt-5* and o* models. */
  temperature?: number;
  /** testKey: the smallest request. An empty answer still counts as success. */
  probe?: boolean;
  /** What the call is for, in structured form. Providers ignore it; the offline demo answers from it. */
  cue?: DemoCue;
}

export interface CompleteResult {
  text: string;
  model: string;
}

export type CompleteFn = (request: CompleteRequest) => Promise<CompleteResult>;

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface InlineImage {
  mediaType: string;
  /** Raw base64. */
  data: string;
}

/** Loads one image for the reading. `url` is already the small pbs.twimg.com variant. */
export type ImageLoader = (url: string, signal?: AbortSignal) => Promise<InlineImage>;

export type SlopKit = Pick<
  typeof antislop,
  'detectLang' | 'scanSlop' | 'needsRewrite' | 'autofix' | 'promptRules' | 'rewriteBrief' | 'toMarks'
>;

export interface AiDeps {
  complete: CompleteFn;
  loadImage: ImageLoader;
  slop: SlopKit;
  newId: () => string;
}

/** The parts of a voice the prompts use. Saved voices and unsaved ones (Try it) both fit. */
export type VoiceLike = Pick<Voice, 'name' | 'description' | 'language' | 'tone' | 'leanOn' | 'neverSay' | 'examples'>;

export type DemoCue =
  | { task: 'test' }
  | { task: 'read'; view: ThreadView; attached: ImageSlot[] }
  | { task: 'draft'; view: ThreadView; request: DraftRequest; voice: VoiceLike; count: number; avoid: string[] }
  | { task: 'rewrite'; items: { id: string; text: string }[] }
  | { task: 'sample'; sample: string; voice: VoiceLike }
  | { task: 'voice'; posts: string[]; median: number; langs: Record<string, number> };
