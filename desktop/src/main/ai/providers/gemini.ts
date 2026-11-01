// Google Gemini generateContent (v1beta).
//
// Gemini 2.5 pays for thinking out of maxOutputTokens. On non-Pro models
// thinking is switched off (thinkingBudget 0), or a short answer comes back
// empty. Pro models can't switch it off, so they keep a bounded budget and get
// the room for it on top of the answer.

import { isObject } from '../json';
import type { CompleteRequest, CompleteResult } from '../types';
import { PROBE_TIMEOUT_MS, emptyAnswer, httpError, postJson, type ProviderContext } from './http';

export const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

export const isProModel = (model: string) => /-pro(?:\b|-)/i.test(model);

/** Pro models: the thinking budget, and the room added for it. */
export const PRO_THINKING_BUDGET = 1024;
export const PRO_THINKING_ROOM = 2048;

export async function completeGemini(ctx: ProviderContext, req: CompleteRequest): Promise<CompleteResult> {
  const pro = isProModel(req.model);
  const generationConfig: Record<string, unknown> = {
    maxOutputTokens: pro && !req.probe ? req.maxTokens + PRO_THINKING_ROOM : req.maxTokens,
    thinkingConfig: { thinkingBudget: pro ? (req.probe ? 128 : PRO_THINKING_BUDGET) : 0 },
  };
  if (req.json) generationConfig.responseMimeType = 'application/json';
  if (req.temperature !== undefined) generationConfig.temperature = req.temperature;

  const body: Record<string, unknown> = {
    contents: [
      {
        role: 'user',
        parts: req.parts.map((p) => (p.type === 'text' ? { text: p.text } : { inline_data: { mime_type: p.mediaType, data: p.data } })),
      },
    ],
    generationConfig,
  };
  if (req.system) body.systemInstruction = { parts: [{ text: req.system }] };

  const res = await postJson(
    ctx,
    `${GEMINI_BASE}/${encodeURIComponent(req.model)}:generateContent`,
    { 'x-goog-api-key': ctx.apiKey },
    body,
    req.signal,
    req.probe ? PROBE_TIMEOUT_MS : undefined,
  );
  if (!res.ok) throw httpError(ctx, res.status, res.body, req.model);

  const data = isObject(res.body) ? res.body : {};
  const feedback = isObject(data.promptFeedback) ? data.promptFeedback : {};
  const candidate = Array.isArray(data.candidates) && isObject(data.candidates[0]) ? data.candidates[0] : {};
  const content = isObject(candidate.content) ? candidate.content : {};
  const parts = Array.isArray(content.parts) ? content.parts : [];
  const text = parts
    .map((p) => (isObject(p) && p.thought !== true && typeof p.text === 'string' ? p.text : ''))
    .join('')
    .trim();
  if (!text && !req.probe) {
    const finish = candidate.finishReason;
    if (feedback.blockReason || finish === 'SAFETY' || finish === 'PROHIBITED_CONTENT' || finish === 'BLOCKLIST') throw emptyAnswer(ctx.provider, 'blocked');
    throw emptyAnswer(ctx.provider, finish === 'MAX_TOKENS' ? 'length' : undefined);
  }
  return { text, model: req.model };
}
