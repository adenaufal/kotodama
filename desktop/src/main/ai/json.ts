// Lenient JSON for model answers. Claude has no JSON mode, and every provider
// sometimes wraps the object in a code fence or a sentence of prose. Take the
// first object that parses: whole text, then fenced blocks, then each balanced
// {...} span, each also tried with trailing commas removed.

import { AiError } from './errors';

export type JsonObject = Record<string, unknown>;

const FENCE = /```[a-z]*[ \t]*\n?([\s\S]*?)```/gi;

function tryParse(text: string): unknown {
  for (const candidate of [text, text.replace(/,\s*([}\]])/g, '$1')]) {
    try {
      return JSON.parse(candidate);
    } catch {
      // next candidate
    }
  }
  return undefined;
}

/** End index (exclusive) of the balanced object or array starting at `start`, or -1. */
function balancedEnd(text: string, start: number): number {
  const open = text[start];
  const close = open === '{' ? '}' : ']';
  let depth = 0;
  let inString = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (ch === '\\') i++;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === open) depth++;
    else if (ch === close && --depth === 0) return i + 1;
  }
  return -1;
}

function scan(text: string, opener: '{' | '['): unknown {
  for (let start = text.indexOf(opener); start !== -1; start = text.indexOf(opener, start + 1)) {
    const end = balancedEnd(text, start);
    if (end === -1) continue;
    const value = tryParse(text.slice(start, end));
    if (value !== undefined) return value;
  }
  return undefined;
}

/** The first JSON value in a model's answer, or undefined. */
export function parseLooseJson(raw: string): unknown {
  const text = raw.replace(/^\u{FEFF}/u, '').trim();
  if (!text) return undefined;
  const whole = tryParse(text);
  if (whole !== undefined) return whole;
  for (const m of text.matchAll(FENCE)) {
    const inner = m[1].trim();
    const value = tryParse(inner) ?? scan(inner, '{') ?? scan(inner, '[');
    if (value !== undefined) return value;
  }
  return scan(text, '{') ?? scan(text, '[');
}

/** The first JSON object in a model's answer. A bare array becomes { [arrayKey]: array }. */
export function parseJsonObject(raw: string, arrayKey?: string): JsonObject {
  const value = parseLooseJson(raw);
  if (isObject(value)) return value;
  if (Array.isArray(value) && arrayKey) return { [arrayKey]: value };
  throw new AiError("The AI's answer wasn't in the format Kotodama expects. Try again.", 'other');
}

export function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function str(value: unknown): string {
  return typeof value === 'string' ? value : typeof value === 'number' ? String(value) : '';
}

export function num(value: unknown): number | undefined {
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value.replace(/[^\d.-]/g, '')) : NaN;
  return Number.isFinite(n) ? n : undefined;
}

export function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}
