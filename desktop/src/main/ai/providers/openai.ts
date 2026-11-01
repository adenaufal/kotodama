// OpenAI Chat Completions.
//
// gpt-5* and o* are reasoning models: no temperature, and max_completion_tokens
// covers the hidden reasoning too, so they get extra room. gpt-5* also gets
// reasoning_effort 'low'. If a 400 names a parameter the model doesn't take,
// the request is sent once more without it.

import { isObject } from '../json';
import type { CompleteRequest, CompleteResult } from '../types';
import { PROBE_TIMEOUT_MS, emptyAnswer, errorInfo, httpError, postJson, type ProviderContext } from './http';

export const OPENAI_URL = 'https://api.openai.com/v1/chat/completions';

/** Headroom for reasoning tokens, on top of the visible answer. */
export const REASONING_ROOM = 4096;

export const isReasoningModel = (model: string) => /^(?:gpt-5|o\d)/i.test(model);

/** Parameters a retry may drop. */
const OPTIONAL = ['temperature', 'reasoning_effort', 'response_format', 'max_completion_tokens'] as const;

/** The optional parameter a 400 complains about, if it names one this request sent. */
export function unsupportedParam(body: unknown, sent: Record<string, unknown>): string | undefined {
  const info = errorInfo(body);
  const text = info.message.toLowerCase();
  const complains = /unsupported|not supported|does not support|isn't supported|not allowed|only the default/.test(text) || /unsupported/.test(info.code);
  return OPTIONAL.find((p) => p in sent && (info.param === p || (complains && text.includes(p))));
}

export async function completeOpenAI(ctx: ProviderContext, req: CompleteRequest): Promise<CompleteResult> {
  const reasoning = isReasoningModel(req.model);
  const hasImages = req.parts.some((p) => p.type === 'image');
  const content = hasImages
    ? req.parts.map((p) =>
        p.type === 'text' ? { type: 'text', text: p.text } : { type: 'image_url', image_url: { url: `data:${p.mediaType};base64,${p.data}`, detail: 'auto' } },
      )
    : req.parts.map((p) => (p.type === 'text' ? p.text : '')).join('\n\n');

  const body: Record<string, unknown> = {
    model: req.model,
    messages: [...(req.system ? [{ role: 'system', content: req.system }] : []), { role: 'user', content }],
    max_completion_tokens: reasoning && !req.probe ? req.maxTokens + REASONING_ROOM : req.maxTokens,
  };
  if (req.json) body.response_format = { type: 'json_object' };
  if (/^gpt-5/i.test(req.model)) body.reasoning_effort = 'low';
  if (!reasoning && req.temperature !== undefined) body.temperature = req.temperature;

  const timeout = req.probe ? PROBE_TIMEOUT_MS : undefined;
  const headers = { authorization: `Bearer ${ctx.apiKey}` };
  let res = await postJson(ctx, OPENAI_URL, headers, body, req.signal, timeout);
  if (!res.ok && res.status === 400) {
    const param = unsupportedParam(res.body, body);
    if (param) {
      if (param === 'max_completion_tokens') body.max_tokens = body.max_completion_tokens;
      delete body[param];
      res = await postJson(ctx, OPENAI_URL, headers, body, req.signal, timeout);
    }
  }
  if (!res.ok) throw httpError(ctx, res.status, res.body, req.model);

  const data = isObject(res.body) ? res.body : {};
  const choice = Array.isArray(data.choices) && isObject(data.choices[0]) ? data.choices[0] : {};
  const message = isObject(choice.message) ? choice.message : {};
  const text = typeof message.content === 'string' ? message.content.trim() : '';
  if (!text && !req.probe) {
    if (typeof message.refusal === 'string' && message.refusal) throw emptyAnswer(ctx.provider, 'refusal');
    throw emptyAnswer(ctx.provider, choice.finish_reason === 'length' ? 'length' : choice.finish_reason === 'content_filter' ? 'blocked' : undefined);
  }
  return { text, model: req.model };
}
