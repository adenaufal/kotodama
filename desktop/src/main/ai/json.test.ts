import { describe, expect, it } from 'vitest';
import { AiError } from './errors';
import { parseJsonObject, parseLooseJson } from './json';

describe('lenient JSON parsing', () => {
  it('parses a plain object', () => {
    expect(parseJsonObject('{"drafts":[{"text":"a"}]}')).toEqual({ drafts: [{ text: 'a' }] });
  });

  it('takes the object out of a code fence', () => {
    expect(parseJsonObject('```json\n{"gist":"x","notes":[]}\n```')).toEqual({ gist: 'x', notes: [] });
    expect(parseJsonObject('```\n{"a":1}\n```')).toEqual({ a: 1 });
  });

  it('skips leading and trailing prose', () => {
    const raw = 'Sure! Here are the drafts you asked for:\n{"drafts":[{"text":"One","note":"n"}]}\nLet me know if you want changes.';
    expect(parseJsonObject(raw)).toEqual({ drafts: [{ text: 'One', note: 'n' }] });
  });

  it('is not fooled by braces inside strings or by an earlier non-JSON brace', () => {
    const raw = 'Note {not json} first. {"text":"use {braces} and \\"quotes\\"","highlight":"}"}';
    expect(parseJsonObject(raw)).toEqual({ text: 'use {braces} and "quotes"', highlight: '}' });
  });

  it('forgives trailing commas', () => {
    expect(parseJsonObject('{"drafts":[{"text":"a",},],}')).toEqual({ drafts: [{ text: 'a' }] });
  });

  it('wraps a bare array under the given key', () => {
    expect(parseJsonObject('[{"text":"a"}]', 'drafts')).toEqual({ drafts: [{ text: 'a' }] });
  });

  it('throws an AiError of kind other when nothing parses', () => {
    expect(() => parseJsonObject('I could not do that.')).toThrow(AiError);
    try {
      parseJsonObject('{"unterminated": ');
    } catch (error) {
      expect((error as AiError).kind).toBe('other');
    }
    expect(parseLooseJson('')).toBeUndefined();
  });
});
