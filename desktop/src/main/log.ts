// Diagnostic logs (Settings > Privacy, off by default): errors and warnings in
// <userData>/logs/kotodama.log, for when the user reports a problem. Only what
// Kotodama itself says goes in (messages, error kinds, stacks). Never post
// text, drafts, intents or keys: callers pass errors, not content.

import { appendFileSync, existsSync, mkdirSync, renameSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';

const MAX_BYTES = 1_000_000;
const MAX_ENTRY = 4000;

let file: string | null = null;
let enabled = false;

/** Call once at startup. Mirrors console.error/warn into the log while it's on. */
export function startDiagnostics(userData: string): void {
  if (file) return;
  file = join(userData, 'logs', 'kotodama.log');
  for (const level of ['error', 'warn'] as const) {
    const original = console[level].bind(console);
    console[level] = (...args: unknown[]) => {
      original(...args);
      write(level, args);
    };
  }
}

export function setDiagnostics(on: boolean): void {
  enabled = on;
}

export function logError(scope: string, error: unknown): void {
  write('error', [`[${scope}]`, error]);
}

export function logWarn(scope: string, message: string): void {
  write('warn', [`[${scope}]`, message]);
}

export function logPath(): string | null {
  return file;
}

function write(level: 'error' | 'warn', args: unknown[]): void {
  if (!enabled || !file) return;
  try {
    const text = args.map(describe).join(' ').slice(0, MAX_ENTRY);
    mkdirSync(dirname(file), { recursive: true });
    if (existsSync(file) && statSync(file).size > MAX_BYTES) renameSync(file, file.replace(/\.log$/, '.old.log'));
    appendFileSync(file, `${new Date().toISOString()} ${level.toUpperCase()} ${text}\n`);
  } catch {
    // Logging must never break the app.
  }
}

function describe(value: unknown): string {
  if (value instanceof Error) {
    const kind = 'kind' in value ? ` (${String((value as { kind: unknown }).kind)})` : '';
    // JSON.parse errors quote the input, and a corrupt store file holds posts and drafts.
    const message = value.name === 'SyntaxError' ? value.message.replace(/"(?:[^"\\]|\\.)*"(?:\.\.\.)?/g, '"..."') : value.message;
    return `${value.name}${kind}: ${message}${value.stack ? `\n${value.stack.split('\n').slice(1, 8).join('\n')}` : ''}`;
  }
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}
