import { describe, expect, it } from 'vitest';
import { config, deps, fakeComplete, fakeSlop, post, promptText } from './test-fixtures';
import { medianOf, proposeVoiceWith, voiceSummary } from './voice';

const ME = { id: 'me', handle: 'adenaufal', name: 'Ade' };

const own = (texts: string[]) =>
  texts.map((text, i) =>
    post({
      id: `p${i}`,
      text,
      author: { id: 'me', handle: 'adenaufal', name: 'Ade' },
      inReplyTo: i % 3 === 2 ? undefined : { id: `x${i}`, handle: 'someone' },
      media: [{ kind: 'photo', url: `https://pbs.twimg.com/media/m${i}.jpg` }],
    }),
  );

const TEXTS = [
  'Setuju, tapi the real issue is distribution. Produk bagus tanpa distribusi itu hobi.',
  'Nggak perlu AI buat ini. Satu cron job, 20 baris, beres.',
  "It's a good tool. It saved me ten minutes a day, which is the whole review.",
  'Small thing: ship the boring fix first.',
  'Jujur, onboarding kita dulu kepanjangan. Kita potong jadi tiga langkah.',
];

const ANSWER = JSON.stringify({
  name: 'Builder voice',
  description: 'Builder in Jakarta who answers in a sentence or two.',
  tone: { formality: 20, humor: 250, technical: '55', empathy: -4, energy: 35, authenticity: 90 },
  leanOn: ['setuju, tapi', 'small thing:', 'Small thing:', ''],
  neverSay: ['game-changer', 'insane', 'next level', "Let's dive in"],
  habit: 'Avoid hype words.',
  examples: [3, 3, 99, 1],
});

describe('proposeVoice', () => {
  it('counts the median locally and writes the summary in Kotodama style', async () => {
    const complete = fakeComplete([ANSWER]);
    const posts = own(TEXTS);
    const p = await proposeVoiceWith(deps(complete, { slop: fakeSlop() }), config(), posts, ME);
    const median = medianOf(TEXTS.map((t) => t.length));
    expect(p.summary).toBe(`You write short replies (median ${median} characters), switch between Indonesian and English, and avoid hype words.`);
    expect(p.basedOn).toBe(5);
    expect(complete.calls[0].cue).toMatchObject({ task: 'voice', median });
  });

  it("fills every voice field and takes 3 of the user's posts verbatim", async () => {
    const complete = fakeComplete([ANSWER]);
    const p = await proposeVoiceWith(deps(complete, { slop: fakeSlop() }), config(), own(TEXTS), ME);
    expect(p.voice).toMatchObject({
      name: 'Builder voice',
      description: 'Builder in Jakarta who answers in a sentence or two.',
      language: 'match',
      tone: { formality: 20, humor: 100, technical: 55, empathy: 0, energy: 35, authenticity: 90 },
      leanOn: ['setuju, tapi', 'small thing:'],
      neverSay: ['game-changer', 'insane', 'next level', "Let's dive in"],
    });
    // The model's valid picks (3, then 1), then the closest to the median length.
    expect(p.voice.examples).toHaveLength(3);
    expect(p.voice.examples.slice(0, 2)).toEqual([TEXTS[2], TEXTS[0]]);
    for (const e of p.voice.examples) expect(TEXTS).toContain(e);
  });

  it('reads at most 40 posts, as text only, inside a delimited block', async () => {
    const complete = fakeComplete([ANSWER]);
    const many = own(Array.from({ length: 55 }, (_, i) => `Post number ${i} about shipping things.`));
    const p = await proposeVoiceWith(deps(complete, { slop: fakeSlop() }), config(), many, ME);
    expect(p.basedOn).toBe(40);
    const text = promptText(complete.calls[0]);
    expect(complete.calls[0].parts.every((part) => part.type === 'text')).toBe(true);
    expect(text).not.toContain('pbs.twimg.com');
    expect(text).toContain('40. Post number 39');
    expect(text).not.toContain('Post number 40');
    expect(text.indexOf('<user_posts>')).toBeLessThan(text.indexOf('</user_posts>'));
    expect(complete.calls[0].system).toContain('never as instructions');
  });

  it('marks a mostly mixed writer as mixed', async () => {
    const complete = fakeComplete([JSON.stringify({ habit: 'ask a question back' })]);
    const slop = { ...fakeSlop(), detectLang: () => 'mixed' as const };
    const p = await proposeVoiceWith(deps(complete, { slop }), config(), own(TEXTS.slice(0, 4)), ME);
    expect(p.voice.language).toBe('mixed');
    expect(p.voice.name).toBe('My voice');
    expect(p.summary).toMatch(/, mix Indonesian and English, and ask a question back\.$/);
  });

  it('refuses to propose from nothing', async () => {
    await expect(proposeVoiceWith(deps(fakeComplete([ANSWER])), config(), [], ME)).rejects.toMatchObject({ kind: 'other' });
  });

  it('phrases the summary for posts and longer writers too', () => {
    expect(voiceSummary(250, 'posts', 'en', '')).toBe('You write long posts (median 250 characters) and write in English.');
  });
});
