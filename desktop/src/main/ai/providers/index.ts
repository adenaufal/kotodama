// The one provider call every step goes through:
// complete({ model, system, parts, maxTokens, json, signal }) returns { text, model }.

import type { Provider } from '@shared/types';
import type { AiConfig } from '../config';
import type { CompleteFn, CompleteRequest, CompleteResult, FetchLike } from '../types';
import { completeClaude } from './claude';
import { completeGemini } from './gemini';
import type { ProviderContext } from './http';
import { completeOpenAI } from './openai';

const BY_PROVIDER: Record<Provider, (ctx: ProviderContext, req: CompleteRequest) => Promise<CompleteResult>> = {
  claude: completeClaude,
  openai: completeOpenAI,
  gemini: completeGemini,
};

export function createComplete(config: Pick<AiConfig, 'provider' | 'apiKey' | 'onRequest'>, fetchImpl: FetchLike = (input, init) => fetch(input, init)): CompleteFn {
  const ctx: ProviderContext = { provider: config.provider, apiKey: config.apiKey, fetch: fetchImpl, onRequest: config.onRequest };
  const call = BY_PROVIDER[config.provider];
  return (req) => call(ctx, req);
}
