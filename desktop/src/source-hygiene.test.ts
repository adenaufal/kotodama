// Source hygiene: no raw invisible or line-separator characters in source.
// A raw U+2028 inside a regex literal is a syntax error, and zero-width or
// bidi characters hide what code does. Write them as \u{...} escapes.
// (Some editing tools turn \uXXXX escapes into raw characters; the braced
// form survives.)

import { readdirSync, readFileSync } from 'node:fs';
import { extname, join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOTS = ['src', 'scripts', 'resources'];
const EXTENSIONS = new Set(['.ts', '.tsx', '.mts', '.cjs', '.js', '.css', '.html']);
const BAD = /[\u{2028}\u{2029}\u{200B}-\u{200F}\u{202A}-\u{202E}\u{2060}-\u{2064}\u{2066}-\u{2069}\u{FEFF}\u{E000}-\u{F8FF}]/u;

function* files(dir: string): Generator<string> {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* files(path);
    else if (EXTENSIONS.has(extname(entry.name))) yield path;
  }
}

describe('source hygiene', () => {
  it('has no raw invisible or line-separator characters', () => {
    const found: string[] = [];
    for (const root of ROOTS) {
      for (const file of files(root)) {
        readFileSync(file, 'utf8')
          .split('\n')
          .forEach((line, i) => {
            const m = BAD.exec(line);
            if (m) found.push(`${relative('.', file)}:${i + 1} U+${m[0].codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}`);
          });
      }
    }
    expect(found).toEqual([]);
  });
});
