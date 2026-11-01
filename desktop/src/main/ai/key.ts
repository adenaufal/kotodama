// testKey: the smallest request that proves the key and the model work.

import { writingModel, type AiConfig } from './config';
import { isAbortError, toAiError, type AiErrorKind } from './errors';
import type { AiDeps } from './types';

export type TestKeyResult = { ok: true; model: string } | { ok: false; error: string; kind: AiErrorKind };

export async function testKeyWith(deps: AiDeps, config: AiConfig, model?: string): Promise<TestKeyResult> {
  const id = model || writingModel(config);
  try {
    await deps.complete({
      model: id,
      system: 'Reply with the word OK.',
      parts: [{ type: 'text', text: 'OK?' }],
      maxTokens: 16,
      probe: true,
      signal: config.signal,
      cue: { task: 'test' },
    });
    return { ok: true, model: id };
  } catch (error) {
    if (isAbortError(error)) return { ok: false, error: 'Stopped.', kind: 'other' };
    const e = toAiError(error);
    return { ok: false, error: e.message, kind: e.kind };
  }
}
