import { describe, expect, it } from 'vitest';
import type { Provider } from '@shared/types';
import { AiError } from './errors';
import { testKeyWith } from './key';
import { createComplete } from './providers';
import { postJson } from './providers/http';
import { REASONING_ROOM } from './providers/openai';
import { config, deps } from './test-fixtures';
import type { CompleteRequest, FetchLike } from './types';

const KEY = 'sk-ant-test-key-123456';

interface Sent {
  url: string;
  headers: Record<string, string>;
  body: Record<string, any>;
}

type Reply = { status?: number; body: unknown } | Error;

function fakeFetch(replies: Reply[]): FetchLike & { sent: Sent[] } {
  const sent: Sent[] = [];
  const fn: FetchLike = async (url, init) => {
    sent.push({ url, headers: (init?.headers ?? {}) as Record<string, string>, body: JSON.parse(String(init?.body ?? '{}')) });
    const next = replies.length > 1 ? replies.shift()! : replies[0];
    if (next instanceof Error) throw next;
    return new Response(JSON.stringify(next.body), { status: next.status ?? 200, headers: { 'content-type': 'application/json' } });
  };
  return Object.assign(fn, { sent });
}

const OK: Record<Provider, unknown> = {
  claude: { model: 'claude-sonnet-5-5', content: [{ type: 'text', text: 'Hello' }], stop_reason: 'end_turn' },
  openai: { choices: [{ message: { content: 'Hello' }, finish_reason: 'stop' }] },
  gemini: { candidates: [{ content: { parts: [{ text: 'thinking...', thought: true }, { text: 'Hello' }] }, finishReason: 'STOP' }] },
};

function request(over: Partial<CompleteRequest> = {}): CompleteRequest {
  return { model: 'claude-sonnet-5-5', system: 'Be brief.', parts: [{ type: 'text', text: 'Hi' }], maxTokens: 500, ...over };
}

function setup(provider: Provider, replies: Reply[], apiKey = KEY) {
  let requests = 0;
  const fetch = fakeFetch(replies);
  const complete = createComplete({ provider, apiKey, onRequest: () => requests++ }, fetch);
  return { fetch, complete, requests: () => requests };
}

async function failure(provider: Provider, reply: Reply, model = 'some-model'): Promise<AiError> {
  const { complete } = setup(provider, [reply]);
  try {
    await complete(request({ model }));
  } catch (error) {
    return error as AiError;
  }
  throw new Error('expected a failure');
}

describe('Claude', () => {
  it('never sends temperature, top_p or top_k, and never prefills', async () => {
    const { fetch, complete } = setup('claude', [{ body: OK.claude }]);
    const result = await complete(request({ temperature: 0.8, json: true }));
    expect(result).toEqual({ text: 'Hello', model: 'claude-sonnet-5-5' });
    const { url, headers, body } = fetch.sent[0];
    expect(url).toBe('https://api.anthropic.com/v1/messages');
    expect(headers['x-api-key']).toBe(KEY);
    expect(headers['anthropic-version']).toBe('2023-06-01');
    expect(body).not.toHaveProperty('temperature');
    expect(body).not.toHaveProperty('top_p');
    expect(body).not.toHaveProperty('top_k');
    expect(body.messages).toHaveLength(1);
    expect(body.messages[0].role).toBe('user');
    expect(body).toMatchObject({ model: 'claude-sonnet-5-5', max_tokens: 500, system: 'Be brief.' });
  });

  it('sends images as base64 blocks in order', async () => {
    const { fetch, complete } = setup('claude', [{ body: OK.claude }]);
    await complete(request({ parts: [{ type: 'text', text: 'Image 1:' }, { type: 'image', mediaType: 'image/jpeg', data: 'AAAA' }, { type: 'text', text: 'Read it.' }] }));
    expect(fetch.sent[0].body.messages[0].content).toEqual([
      { type: 'text', text: 'Image 1:' },
      { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: 'AAAA' } },
      { type: 'text', text: 'Read it.' },
    ]);
  });
});

describe('OpenAI', () => {
  it('gives gpt-5* no temperature, low reasoning effort, JSON mode and room for reasoning', async () => {
    const { fetch, complete } = setup('openai', [{ body: OK.openai }]);
    await complete(request({ model: 'gpt-5.2', temperature: 0.8, json: true }));
    const { url, headers, body } = fetch.sent[0];
    expect(url).toBe('https://api.openai.com/v1/chat/completions');
    expect(headers.authorization).toBe(`Bearer ${KEY}`);
    expect(body).not.toHaveProperty('temperature');
    expect(body).not.toHaveProperty('max_tokens');
    expect(body).toMatchObject({ reasoning_effort: 'low', response_format: { type: 'json_object' }, max_completion_tokens: 500 + REASONING_ROOM });
    expect(body.messages[0]).toEqual({ role: 'system', content: 'Be brief.' });
  });

  it('omits temperature for o* models and keeps it for the others', async () => {
    const o = setup('openai', [{ body: OK.openai }]);
    await o.complete(request({ model: 'o4-mini', temperature: 0.8 }));
    expect(o.fetch.sent[0].body).not.toHaveProperty('temperature');
    expect(o.fetch.sent[0].body).not.toHaveProperty('reasoning_effort');

    const mini = setup('openai', [{ body: OK.openai }]);
    await mini.complete(request({ model: 'gpt-4o-mini', temperature: 0.2 }));
    expect(mini.fetch.sent[0].body).toMatchObject({ temperature: 0.2, max_completion_tokens: 500 });
  });

  it('retries once without a parameter a 400 names as unsupported, counting both requests', async () => {
    const { fetch, complete, requests } = setup('openai', [
      { status: 400, body: { error: { message: "Unsupported parameter: 'reasoning_effort' is not supported with this model.", param: 'reasoning_effort', code: 'unsupported_parameter' } } },
      { body: OK.openai },
    ]);
    const result = await complete(request({ model: 'gpt-5-mini' }));
    expect(result.text).toBe('Hello');
    expect(fetch.sent).toHaveLength(2);
    expect(fetch.sent[0].body).toHaveProperty('reasoning_effort');
    expect(fetch.sent[1].body).not.toHaveProperty('reasoning_effort');
    expect(requests()).toBe(2);
  });

  it('does not retry a 400 that names no parameter it sent', async () => {
    const { fetch, complete } = setup('openai', [{ status: 400, body: { error: { message: 'Invalid messages.' } } }]);
    await expect(complete(request({ model: 'gpt-4.1' }))).rejects.toMatchObject({ kind: 'other' });
    expect(fetch.sent).toHaveLength(1);
  });

  it('sends images as data URLs', async () => {
    const { fetch, complete } = setup('openai', [{ body: OK.openai }]);
    await complete(request({ model: 'gpt-4o-mini', parts: [{ type: 'image', mediaType: 'image/jpeg', data: 'AAAA' }, { type: 'text', text: 'Read it.' }] }));
    expect(fetch.sent[0].body.messages[1].content[0]).toEqual({ type: 'image_url', image_url: { url: 'data:image/jpeg;base64,AAAA', detail: 'auto' } });
  });
});

describe('Gemini', () => {
  it('switches thinking off on non-Pro models and asks for JSON', async () => {
    const { fetch, complete } = setup('gemini', [{ body: OK.gemini }]);
    const result = await complete(request({ model: 'gemini-2.5-flash', json: true }));
    expect(result.text).toBe('Hello');
    const { url, headers, body } = fetch.sent[0];
    expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent');
    expect(headers['x-goog-api-key']).toBe(KEY);
    expect(body.systemInstruction).toEqual({ parts: [{ text: 'Be brief.' }] });
    expect(body.generationConfig).toMatchObject({ maxOutputTokens: 500, responseMimeType: 'application/json', thinkingConfig: { thinkingBudget: 0 } });
  });

  it('lets Pro models think, with a larger output budget', async () => {
    const { fetch, complete } = setup('gemini', [{ body: OK.gemini }]);
    await complete(request({ model: 'gemini-2.5-pro' }));
    const config = fetch.sent[0].body.generationConfig;
    expect(config.thinkingConfig.thinkingBudget).toBeGreaterThan(0);
    expect(config.maxOutputTokens).toBeGreaterThanOrEqual(500 + config.thinkingConfig.thinkingBudget);
  });

  it('sends images as inline_data', async () => {
    const { fetch, complete } = setup('gemini', [{ body: OK.gemini }]);
    await complete(request({ model: 'gemini-2.5-flash-lite', parts: [{ type: 'image', mediaType: 'image/jpeg', data: 'AAAA' }, { type: 'text', text: 'Read it.' }] }));
    expect(fetch.sent[0].body.contents[0].parts).toEqual([{ inline_data: { mime_type: 'image/jpeg', data: 'AAAA' } }, { text: 'Read it.' }]);
  });
});

describe('error mapping', () => {
  it('401 and 403 mean the key', async () => {
    const claude = await failure('claude', { status: 401, body: { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } } });
    expect(claude).toBeInstanceOf(AiError);
    expect(claude).toMatchObject({ kind: 'key', message: "Claude didn't accept your API key." });
    expect(await failure('openai', { status: 403, body: { error: { message: 'Forbidden' } } })).toMatchObject({ kind: 'key', message: "OpenAI didn't accept your API key." });
  });

  it("Gemini's 400 for a bad key means the key too", async () => {
    const body = { error: { code: 400, message: 'API key not valid. Please pass a valid API key.', status: 'INVALID_ARGUMENT', details: [{ reason: 'API_KEY_INVALID' }] } };
    expect(await failure('gemini', { status: 400, body })).toMatchObject({ kind: 'key', message: "Gemini didn't accept your API key." });
  });

  it('429 and quota errors mean quota', async () => {
    expect(await failure('claude', { status: 429, body: { type: 'error', error: { type: 'rate_limit_error', message: 'Rate limited' } } })).toMatchObject({ kind: 'quota' });
    expect(await failure('openai', { status: 429, body: { error: { message: 'You exceeded your current quota.', code: 'insufficient_quota' } } })).toMatchObject({ kind: 'quota' });
    expect(await failure('claude', { status: 400, body: { type: 'error', error: { type: 'invalid_request_error', message: 'Your credit balance is too low.' } } })).toMatchObject({ kind: 'quota' });
    expect(await failure('gemini', { status: 429, body: { error: { status: 'RESOURCE_EXHAUSTED', message: 'Resource exhausted.' } } })).toMatchObject({ kind: 'quota' });
  });

  it('a failed fetch means the network', async () => {
    const error = await failure('claude', new TypeError('fetch failed'));
    expect(error).toMatchObject({ kind: 'network', message: "Couldn't reach Claude. Check your connection and try again." });
  });

  it('a timeout means the network', async () => {
    const hanging: FetchLike = (_url, init) =>
      new Promise((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(init.signal?.reason)));
    const ctx = { provider: 'openai' as const, apiKey: KEY, fetch: hanging };
    await expect(postJson(ctx, 'https://api.openai.com/v1/chat/completions', {}, {}, undefined, 20)).rejects.toMatchObject({
      kind: 'network',
      message: 'OpenAI took too long to answer. Try again.',
    });
  });

  it('anything else is other, with a short message that never contains the key', async () => {
    const leak = { error: { message: `Bad request for ${KEY} and sk-proj-abcdefghijklmnopqrstuvwx and AIzaSyA1234567890abcdefghijklmnop` } };
    const error = await failure('claude', { status: 400, body: leak });
    expect(error.kind).toBe('other');
    expect(error.message).not.toContain(KEY);
    expect(error.message).not.toContain('sk-proj-abcdefghijklmnopqrstuvwx');
    expect(error.message).not.toContain('AIzaSyA1234567890abcdefghijklmnop');
    expect(error.message.length).toBeLessThan(220);
    expect(await failure('openai', { status: 404, body: { error: { message: 'The model does not exist.' } } }, 'gpt-9')).toMatchObject({
      kind: 'other',
      message: 'OpenAI couldn\'t find the model "gpt-9". Pick another one in Settings.',
    });
    expect(await failure('gemini', { status: 503, body: {} })).toMatchObject({ kind: 'other' });
  });

  it('an empty answer is an error, except for the key test', async () => {
    const { complete } = setup('claude', [{ body: { content: [], stop_reason: 'end_turn' } }]);
    await expect(complete(request())).rejects.toMatchObject({ kind: 'other' });
    const probe = await testKeyWith(deps(complete), config());
    expect(probe).toEqual({ ok: true, model: 'claude-sonnet-5-5' });
  });

  it('testKey reports the kind instead of throwing', async () => {
    const { complete } = setup('claude', [{ status: 401, body: { error: { type: 'authentication_error', message: 'invalid x-api-key' } } }]);
    expect(await testKeyWith(deps(complete), config(), 'claude-haiku-5-5')).toEqual({ ok: false, error: "Claude didn't accept your API key.", kind: 'key' });
  });
});

describe('abort', () => {
  it('rethrows a stop as an AbortError, not an AiError', async () => {
    const ac = new AbortController();
    const hanging: FetchLike = (_url, init) =>
      new Promise((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))));
    const complete = createComplete({ provider: 'claude', apiKey: KEY }, hanging);
    const pending = complete(request({ signal: ac.signal }));
    ac.abort();
    const error = await pending.catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(AiError);
    expect((error as Error).name).toBe('AbortError');
  });

  it('sends nothing when already stopped', async () => {
    const ac = new AbortController();
    ac.abort();
    const { fetch, complete, requests } = setup('claude', [{ body: OK.claude }]);
    await expect(complete(request({ signal: ac.signal }))).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetch.sent).toHaveLength(0);
    expect(requests()).toBe(0);
  });
});
