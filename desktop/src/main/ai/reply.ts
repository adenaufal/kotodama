// Every reply text a model writes passes through here before the user sees it:
// no quotes around it, no leading @mention (X adds those), 280 characters at most.

import { xLength } from '@shared/format';
import { X_LIMIT } from './prompt';
import { ELLIPSIS, cleanModelText } from './sanitize';

const QUOTE_PAIRS: Record<string, string> = {
  '"': '"',
  "'": "'",
  '\u{201C}': '\u{201D}',
  '\u{2018}': '\u{2019}',
  '\u{AB}': '\u{BB}',
};

function unwrapQuotes(s: string): string {
  for (let i = 0; i < 2; i++) {
    const open = s[0];
    const close = QUOTE_PAIRS[open];
    if (!close || s.length < 3 || s[s.length - 1] !== close) break;
    const inner = s.slice(1, -1);
    // "Great" is overused, "fine" isn't: those quotes belong to the reply.
    if (inner.includes(open) || inner.includes(close)) break;
    s = inner.trim();
  }
  return s;
}

/** Shorten to X's limit: at a sentence end if that keeps at least half, otherwise at a word, with an ellipsis. */
export function fitToX(s: string, max: number = X_LIMIT): string {
  if (xLength(s) <= max) return s;
  let best = '';
  for (const m of s.matchAll(/[.!?\u{2026}](?=\s|$)/gu)) {
    const head = s.slice(0, (m.index ?? 0) + 1).trim();
    if (xLength(head) > max) break;
    best = head;
  }
  if (best && xLength(best) >= max * 0.5) return best;
  let out = '';
  for (const ch of s) {
    if (xLength(out + ch) > max - 1) break;
    out += ch;
  }
  const space = out.lastIndexOf(' ');
  if (space > out.length * 0.5) out = out.slice(0, space);
  return `${out.replace(/[\s,;:\-]+$/u, '')}${ELLIPSIS}`;
}

/** A model's reply text, ready to show: '' if nothing usable is left. */
export function finishReply(raw: unknown): string {
  let s = unwrapQuotes(cleanModelText(raw));
  s = s.replace(/^(?:@[A-Za-z0-9_]{1,15}[\s,:]*)+/u, '').trim();
  s = unwrapQuotes(s);
  return s ? fitToX(s) : '';
}
