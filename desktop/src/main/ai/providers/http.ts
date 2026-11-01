// One HTTP round trip to a provider, and the mapping from what went wrong to an
// AiError the UI can act on. Keys never appear in an error message.

import { PROVIDERS } from '@shared/models';
import type { Provider } from '@shared/types';
import { AiError, abortError, throwIfAborted } from '../errors';
import { isObject } from '../json';
import type { FetchLike } from '../types';

/** Long enough for a reasoning model, short enough that a dead connection doesn't hang a draft forever. */
export const REQUEST_TIMEOUT_MS = 90_000;
export const PROBE_TIMEOUT_MS = 20_000;

export interface ProviderContext {
  provider: Provider;
  apiKey: string;
  fetch: FetchLike;
  /** Counts each HTTP request (the monthly usage counter). */
  onRequest?: () => void;
}

export interface HttpResult {
  status: number;
  ok: boolean;
  body: unknown;
}

export function providerName(provider: Provider): string {
  return PROVIDERS[provider].short;
}

export async function postJson(
  ctx: ProviderContext,
  url: string,
  headers: Record<string, string>,
  body: unknown,
  signal: AbortSignal | undefined,
  timeoutMs: number = REQUEST_TIMEOUT_MS,
): Promise<HttpResult> {
  throwIfAborted(signal);
  const timeout = AbortSignal.timeout(timeoutMs);
  const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
  const name = providerName(ctx.provider);
  ctx.onRequest?.();
  try {
    const res = await ctx.fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: combined,
    });
    const raw = await res.text();
    let parsed: unknown = undefined;
    try {
      parsed = raw ? JSON.parse(raw) : undefined;
    } catch {
      parsed = raw;
    }
    return { status: res.status, ok: res.ok, body: parsed };
  } catch {
    if (signal?.aborted) throw abortError();
    if (timeout.aborted) throw new AiError(`${name} took too long to answer. Try again.`, 'network');
    throw new AiError(`Couldn't reach ${name}. Check your connection and try again.`, 'network');
  }
}

export interface ErrorInfo {
  message: string;
  code: string;
  type: string;
  param: string;
  status: string;
  reason: string;
}

/** The fields the three providers put in an error body. */
export function errorInfo(body: unknown): ErrorInfo {
  const err = isObject(body) && isObject(body.error) ? body.error : isObject(body) ? body : {};
  const s = (v: unknown) => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '');
  const details = Array.isArray(err.details) ? err.details : [];
  const reason = details.map((d) => (isObject(d) ? s(d.reason) : '')).find(Boolean) ?? '';
  return {
    message: s(err.message) || (typeof body === 'string' ? body : ''),
    code: s(err.code),
    type: s(err.type),
    param: s(err.param),
    status: s(err.status),
    reason,
  };
}

const KEYISH = /\b(?:sk-ant-[\w-]{6,}|sk-[\w-]{12,}|AIza[\w-]{20,})/g;

/** A provider's own message, safe to show: no key, nothing key-shaped, one line, short. */
export function safeDetail(message: string, apiKey: string): string {
  let s = message;
  if (apiKey) s = s.split(apiKey).join('[key]');
  s = s.replace(KEYISH, '[key]').replace(/\s+/g, ' ').trim();
  return s.length > 160 ? `${s.slice(0, 157).trimEnd()}...` : s;
}

export function httpError(ctx: ProviderContext, status: number, body: unknown, model: string): AiError {
  const name = providerName(ctx.provider);
  const info = errorInfo(body);
  const all = `${info.message} ${info.code} ${info.type} ${info.status} ${info.reason}`.toLowerCase();

  if (status === 401 || status === 403 || /api_key_invalid|api key not valid|invalid api key|incorrect api key|invalid x-api-key|authentication_error/.test(all)) {
    return new AiError(`${name} didn't accept your API key.`, 'key');
  }
  if (/insufficient_quota|credit balance|billing|exceeded your current quota/.test(all)) {
    return new AiError(`${name} says your account is out of credit or quota. Check your plan and billing.`, 'quota');
  }
  if (status === 429 || /resource_exhausted|rate_limit|rate limit|quota/.test(all)) {
    return new AiError(`${name} is rate limiting your key. Wait a minute, then try again.`, 'quota');
  }
  if (status === 404 || /not_found|model_not_found|does not exist/.test(all)) {
    return new AiError(`${name} couldn't find the model "${model}". Pick another one in Settings.`, 'other');
  }
  if (status >= 500 || status === 408) {
    return new AiError(`${name} is having trouble right now (HTTP ${status}). Try again in a minute.`, 'other');
  }
  const detail = safeDetail(info.message, ctx.apiKey);
  return new AiError(`${name} couldn't handle the request (HTTP ${status})${detail ? `: ${detail}` : '.'}`, 'other');
}

export function emptyAnswer(provider: Provider, why?: 'refusal' | 'length' | 'blocked'): AiError {
  const name = providerName(provider);
  if (why === 'refusal') return new AiError(`${name} declined to answer this one.`, 'other');
  if (why === 'blocked') return new AiError(`${name} blocked this request with its safety filter.`, 'other');
  if (why === 'length') return new AiError(`${name} ran out of room before answering. Try again.`, 'other');
  return new AiError(`${name} sent back an empty answer. Try again.`, 'other');
}
