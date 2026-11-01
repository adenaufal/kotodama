// Anthropic Messages API.
//
// Never sends temperature, top_p or top_k: Claude 5-family models reject them
// with a 400, and none of the prompts need them. No assistant prefill either.
// There is no JSON mode, so JSON is asked for in the system prompt and parsed
// leniently by the caller.

import { isObject } from '../json';
import type { CompleteRequest, CompleteResult } from '../types';
import { PROBE_TIMEOUT_MS, emptyAnswer, httpError, postJson, type ProviderContext } from './http';

export const CLAUDE_URL = 'https://api.anthropic.com/v1/messages';
export const CLAUDE_VERSION = '2023-06-01';

export async function completeClaude(ctx: ProviderContext, req: CompleteRequest): Promise<CompleteResult> {
  const content = req.parts.map((p) =>
    p.type === 'text' ? { type: 'text', text: p.text } : { type: 'image', source: { type: 'base64', media_type: p.mediaType, data: p.data } },
  );
  const body: Record<string, unknown> = {
    model: req.model,
    max_tokens: req.maxTokens,
    messages: [{ role: 'user', content }],
  };
  if (req.system) body.system = req.system;

  const res = await postJson(
    ctx,
    CLAUDE_URL,
    { 'x-api-key': ctx.apiKey, 'anthropic-version': CLAUDE_VERSION },
    body,
    req.signal,
    req.probe ? PROBE_TIMEOUT_MS : undefined,
  );
  if (!res.ok) throw httpError(ctx, res.status, res.body, req.model);

  const data = isObject(res.body) ? res.body : {};
  const blocks = Array.isArray(data.content) ? data.content : [];
  const text = blocks
    .map((b) => (isObject(b) && b.type === 'text' && typeof b.text === 'string' ? b.text : ''))
    .join('')
    .trim();
  if (!text && !req.probe) {
    const stop = data.stop_reason;
    throw emptyAnswer(ctx.provider, stop === 'refusal' ? 'refusal' : stop === 'max_tokens' ? 'length' : undefined);
  }
  return { text, model: req.model };
}
