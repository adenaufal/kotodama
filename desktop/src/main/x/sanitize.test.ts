import { describe, expect, it } from 'vitest';
import { cleanCount, cleanHandle, cleanId, cleanImageUrl, cleanLang, cleanLine, cleanLinkUrl, cleanText } from './sanitize';

// Invisible characters are written as escapes on purpose: never paste them raw.

describe('cleanText', () => {
  it('drops control characters but keeps newlines and tabs', () => {
    expect(cleanText('a\u0000b\u0007c\u001Bd\u007Fe\u0085f\tg\nh')).toBe('abcdef\tg\nh');
  });

  it('turns every kind of line break into \\n', () => {
    expect(cleanText('a\r\nb\rc\u2028d\u2029e')).toBe('a\nb\nc\nd\ne');
  });

  it('removes characters that hide or reorder text', () => {
    // Bidi override/embedding/isolate, LRM/RLM/ALM, zero-width space, word joiner, BOM, soft hyphen.
    expect(cleanText('re\u202Evil\u202C\u2066x\u2069\u200E\u200F\u061C\u200B\u2060\uFEFF\u00ADok')).toBe('revilxok');
    // Unicode tag characters spelling "ignore", and a variation selector supplement.
    expect(cleanText('hi\u{E0069}\u{E0067}\u{E006E}\u{E006F}\u{E0072}\u{E0065}\u{E0100}!')).toBe('hi!');
    // Blank "filler" letters used for invisible names.
    expect(cleanText('a\u3164b\uFFA0c\u115Fd\u1160e\u180Ef')).toBe('abcdef');
  });

  it('keeps joiners that emoji and scripts need', () => {
    const technologist = '\u{1F469}\u200D\u{1F4BB}';
    expect(cleanText(`ok ${technologist}`)).toBe(`ok ${technologist}`);
    expect(cleanText('\u2764\uFE0F')).toBe('\u2764\uFE0F');
    expect(cleanText('\u0645\u200C\u06CC')).toBe('\u0645\u200C\u06CC');
  });

  it('normalizes with NFKC', () => {
    expect(cleanText('\uFF2B\uFF4F\uFF54\uFF4F \uFB01ne')).toBe('Koto fine');
  });

  it('tidies blank lines and trailing spaces', () => {
    expect(cleanText('  one  \n\n\n\ntwo \t\nthree  ')).toBe('one\n\ntwo\nthree');
  });

  it('caps length without splitting a surrogate pair', () => {
    const s = cleanText('ab\u{1F600}cd', 3);
    expect(s).toBe('ab\u2026');
    const t = cleanText('a\u{1F600}\u{1F600}', 3);
    expect([...t].every((ch) => ch.length === 2 || !/[\uD800-\uDFFF]/.test(ch))).toBe(true);
    expect(t.endsWith('\u2026')).toBe(true);
  });

  it('returns "" for anything that is not a string', () => {
    expect(cleanText(undefined)).toBe('');
    expect(cleanText(42)).toBe('');
    expect(cleanText({ toString: () => 'x' })).toBe('');
  });
});

describe('cleanLine', () => {
  it('makes one line', () => {
    expect(cleanLine('  Rara\n\tPrameswari  ', 50)).toBe('Rara Prameswari');
  });
  it('caps', () => {
    expect(cleanLine('a'.repeat(80), 50)).toHaveLength(50);
  });
});

describe('ids, handles, counts', () => {
  it('cleanHandle', () => {
    expect(cleanHandle('@rarabuilds')).toBe('rarabuilds');
    expect(cleanHandle(' dimasarya_ ')).toBe('dimasarya_');
    expect(cleanHandle('two words')).toBe('');
    expect(cleanHandle('a'.repeat(21))).toBe('');
    expect(cleanHandle('evil/../x')).toBe('');
    expect(cleanHandle(null)).toBe('');
  });

  it('cleanId', () => {
    expect(cleanId('1985100000000000101')).toBe('1985100000000000101');
    expect(cleanId(42)).toBe('42');
    expect(cleanId(1.5)).toBeUndefined();
    expect(cleanId('12a')).toBeUndefined();
    expect(cleanId('1'.repeat(26))).toBeUndefined();
    expect(cleanId('')).toBeUndefined();
  });

  it('cleanCount', () => {
    expect(cleanCount('12034')).toBe(12034);
    expect(cleanCount(310)).toBe(310);
    expect(cleanCount(3.6)).toBe(4);
    expect(cleanCount(-1)).toBeUndefined();
    expect(cleanCount('1e9')).toBeUndefined();
    expect(cleanCount(Number.NaN)).toBeUndefined();
    expect(cleanCount(undefined)).toBeUndefined();
  });

  it('cleanLang', () => {
    expect(cleanLang('en')).toBe('en');
    expect(cleanLang('in')).toBe('in');
    expect(cleanLang('zh-CN')).toBe('zh-cn');
    expect(cleanLang('english')).toBeUndefined();
    expect(cleanLang('en; drop')).toBeUndefined();
  });
});

describe('URLs', () => {
  it('cleanImageUrl keeps only https pbs/abs.twimg.com', () => {
    expect(cleanImageUrl('https://pbs.twimg.com/media/Gz01.jpg?name=small')).toBe('https://pbs.twimg.com/media/Gz01.jpg?name=small');
    expect(cleanImageUrl('https://abs.twimg.com/sticky/default_profile_images/default_profile_normal.png')).toBeDefined();
    expect(cleanImageUrl('http://pbs.twimg.com/media/Gz01.jpg')).toBeUndefined();
    expect(cleanImageUrl('https://video.twimg.com/x.mp4')).toBeUndefined();
    expect(cleanImageUrl('https://pbs.twimg.com.evil.example/a.jpg')).toBeUndefined();
    expect(cleanImageUrl('https://pbs.twimg.com:8443/a.jpg')).toBeUndefined();
    expect(cleanImageUrl('https://user:pw@pbs.twimg.com/a.jpg')).toBeUndefined();
    expect(cleanImageUrl('data:image/png;base64,AAAA')).toBeUndefined();
    expect(cleanImageUrl(`https://pbs.twimg.com/${'a'.repeat(3000)}`)).toBeUndefined();
  });

  it('cleanLinkUrl keeps http(s) only', () => {
    expect(cleanLinkUrl('https://lukman.id/notes')).toBe('https://lukman.id/notes');
    expect(cleanLinkUrl('http://example.com/')).toBe('http://example.com/');
    expect(cleanLinkUrl('javascript:alert(1)')).toBeUndefined();
    expect(cleanLinkUrl('file:///C:/Windows')).toBeUndefined();
    expect(cleanLinkUrl('https://me:secret@example.com/')).toBeUndefined();
    expect(cleanLinkUrl('not a url')).toBeUndefined();
  });
});
