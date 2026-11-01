import { defaultModels } from '@shared/models';
import type { AntiSlopLevel, Conversation, DraftRequest, Provider, Reading, Voice, XAccount } from '@shared/types';

export interface AiConfig {
  provider: Provider;
  apiKey: string;
  writingModel: string;
  readingModel: string;
  antiSlop: AntiSlopLevel;
  /** Called once per HTTP request sent to the provider (the monthly usage counter). */
  onRequest?: () => void;
  signal?: AbortSignal;
  /** KOTODAMA_DEMO=1: canned offline answers, no network. */
  demo?: boolean;
}

export type ReadingResult = Pick<Reading, 'notes' | 'gist' | 'tone' | 'language' | 'imagesRead' | 'imageStatus' | 'model'>;

export interface DraftInput {
  conversation: Conversation;
  reading?: Reading;
  request: DraftRequest;
  voice: Voice;
  viewer?: XAccount;
}

export function writingModel(config: AiConfig): string {
  return config.writingModel || defaultModels(config.provider).writing;
}

export function readingModel(config: AiConfig): string {
  return config.readingModel || defaultModels(config.provider).reading;
}
