import { describe, expect, it } from 'vitest';
import type { DraftRequest, Reading } from '@shared/types';
import { draftRepliesWith, redraftOneWith, trySampleWith } from './drafting';
import { AiError, abortError } from './errors';
import { finishReply } from './reply';
import { NOW, VOICE, config, deps, fakeComplete, fakeSlop, promptText, raraConversation, type FakeRule } from './test-fixtures';

const DASH = '\u{2014}';

const RULES: FakeRule[] = [
  { ruleId: 'hype', label: '"game-changer"', pattern: /game-changer/i, severity: 'hard' },
  { ruleId: 'opener', label: 'chat opener', pattern: /^Great point! /, severity: 'hard', fix: '' },
  { ruleId: 'dash', label: 'em dash', pattern: new RegExp(` ${DASH} `, 'u'), severity: 'soft', fix: ', ' },
];

const REQUEST: DraftRequest = {
  postId: '1985100000000000101',
  intent: 'setuju. ceritain pengalaman: baca thread + gambar dulu baru nulis. santai, jangan jualan',
  tone: 'casual',
  length: 'medium',
  voiceId: VOICE.id,
};

const CLEAN = 'Agreed. Read the whole thread first.';
const SLOPPY = 'Great point! This is a game-changer for replies.';
const DASHED = `Small thing ${DASH} the screenshot matters.`;

const drafts = (...texts: string[]) => JSON.stringify({ drafts: texts.map((text, i) => ({ text, note: `note ${i + 1}` })) });

const input = (over: Partial<Parameters<typeof draftRepliesWith>[2]> = {}) => ({ conversation: raraConversation(), request: REQUEST, voice: VOICE, ...over });

describe('the anti-slop pass', () => {
  it('rewrites only the drafts that need it, in one call, then autofixes the leftovers', async () => {
    const complete = fakeComplete([drafts(CLEAN, SLOPPY, DASHED), JSON.stringify({ drafts: [{ id: 'd2', text: 'Reading the whole thread changed our replies.' }] })]);
    const slop = fakeSlop(RULES);
    const { drafts: out, model } = await draftRepliesWith(deps(complete, { slop }), config(), input(), NOW);

    expect(model).toBe('claude-sonnet-5-5');
    expect(complete.calls).toHaveLength(2);
    const rewrite = complete.calls[1];
    expect(rewrite.cue).toEqual({ task: 'rewrite', items: [{ id: 'd2', text: SLOPPY }] });
    expect(promptText(rewrite)).toContain('<draft id="d2">');
    expect(promptText(rewrite)).toContain('- "game-changer": fix "game-changer"');
    expect(promptText(rewrite)).not.toContain(CLEAN);

    expect(out[0]).toMatchObject({ text: CLEAN, note: 'note 1', slop: { checked: true, rewritten: false, fixed: [], remaining: [] } });
    expect(out[0].slop.original).toBeUndefined();

    expect(out[1].text).toBe('Reading the whole thread changed our replies.');
    expect(out[1].slop).toEqual({
      checked: true,
      rewritten: true,
      fixed: [
        { ruleId: 'hype', label: '"game-changer"' },
        { ruleId: 'opener', label: 'chat opener' },
      ],
      remaining: [],
      original: SLOPPY,
    });

    expect(out[2].text).toBe('Small thing, the screenshot matters.');
    expect(out[2].slop).toEqual({ checked: true, rewritten: false, fixed: [{ ruleId: 'dash', label: 'em dash' }], remaining: [], original: DASHED });
    // The rewritten draft was scanned again.
    expect(slop.scanned).toContain('Reading the whole thread changed our replies.');
  });

  it('shows what is still there instead of hiding it', async () => {
    const complete = fakeComplete([drafts(SLOPPY), JSON.stringify({ drafts: [{ id: 'd1', text: 'Still a game-changer, honestly.' }] })]);
    const { drafts: out } = await draftRepliesWith(deps(complete, { slop: fakeSlop(RULES) }), config(), input(), NOW);
    expect(out[0].slop).toEqual({
      checked: true,
      rewritten: true,
      fixed: [{ ruleId: 'opener', label: 'chat opener' }],
      remaining: [{ ruleId: 'hype', label: '"game-changer"' }],
      original: SLOPPY,
    });
  });

  it('keeps the drafts and still autofixes when the rewrite call fails', async () => {
    const complete = fakeComplete([drafts(SLOPPY, CLEAN), new AiError("Couldn't reach Claude.", 'network')]);
    const { drafts: out } = await draftRepliesWith(deps(complete, { slop: fakeSlop(RULES) }), config(), input(), NOW);
    expect(out[0].text).toBe('This is a game-changer for replies.');
    expect(out[0].slop).toMatchObject({ rewritten: false, fixed: [{ ruleId: 'opener' }], remaining: [{ ruleId: 'hype' }], original: SLOPPY });
    expect(out[1].text).toBe(CLEAN);
  });

  it('passes a stop during the rewrite through as an abort', async () => {
    const complete = fakeComplete([drafts(SLOPPY), abortError()]);
    await expect(draftRepliesWith(deps(complete, { slop: fakeSlop(RULES) }), config(), input(), NOW)).rejects.toMatchObject({ name: 'AbortError' });
  });

  it("touches nothing when anti-slop is 'off'", async () => {
    const complete = fakeComplete([drafts(SLOPPY, DASHED)]);
    const slop = fakeSlop(RULES);
    const { drafts: out } = await draftRepliesWith(deps(complete, { slop }), config({ antiSlop: 'off' }), input(), NOW);
    expect(complete.calls).toHaveLength(1);
    expect(slop.scanned).toEqual([]);
    expect(complete.calls[0].system).not.toContain('ANTI-SLOP RULES');
    expect(out.map((d) => d.text)).toEqual([SLOPPY, DASHED]);
    expect(out.every((d) => !d.slop.checked && !d.slop.rewritten && !d.slop.fixed.length && !d.slop.remaining.length)).toBe(true);
  });
});

describe('the drafting prompt', () => {
  const reading: Reading = {
    postId: '1985100000000000101',
    status: 'done',
    notes: [
      { id: 'n1', anchor: { kind: 'text', postId: '1985100000000000101', quote: 'they read the post, not the conversation' }, title: "Rara's point", body: 'Tools miss the thread.' },
      { id: 'n2', anchor: { kind: 'image', postId: '1985100000000000101', index: 0 }, title: 'The screenshot', body: 'A generic reply four seconds later.' },
      { id: 'timing', anchor: { kind: 'stats', postId: '1985100000000000101' }, title: 'Timing', body: '18 replies in 12 minutes.' },
    ],
    gist: 'Reply tools ignore the thread.',
    tone: 'dry',
    imagesRead: 1,
    imageStatus: 'read',
    at: new Date(NOW).toISOString(),
  };

  it('covers the role, the voice, the anti-slop rules and the hard rules', async () => {
    const complete = fakeComplete([drafts(CLEAN)]);
    await draftRepliesWith(deps(complete, { slop: fakeSlop() }), config(), input({ reading }), NOW);
    const { system, temperature, json } = complete.calls[0];
    expect(json).toBe(true);
    expect(temperature).toBeDefined();
    for (const piece of [
      'presses Post on X themselves',
      'Voice: Builder voice',
      "Who's talking: Indie builder.",
      'Reply in the language of the focal post. If it mixes Indonesian and English, mix them the same way.',
      'Tone: casual, light humor where it fits, technical where it helps, direct, even, candid and first-person.',
      '"what worked for us"',
      'Never use: "Great point!", "game-changer", "emoji"',
      'Style reference only: never copy their content',
      'ANTI-SLOP RULES (en, strict)',
      'Never invent facts, numbers, links',
      "Don't start with an @mention",
      "Don't wrap the reply in quotation marks",
      'No hashtags and no emoji.',
      'A draft is at most 220 characters, never more than 280',
      'Tone for this reply: casual',
      'often a terse note in Indonesian',
      'Never guess anyone\'s gender',
      '{"drafts":[{"text":"...","note":"..."}]} with exactly 3 drafts',
    ]) {
      expect(system).toContain(piece);
    }
  });

  it('puts the intent and the reading outside the X data block, and leaves out the timing note', async () => {
    const complete = fakeComplete([drafts(CLEAN)]);
    await draftRepliesWith(deps(complete, { slop: fakeSlop() }), config(), input({ reading }), NOW);
    const text = promptText(complete.calls[0]);
    const end = text.indexOf('</x_thread>');
    expect(text.indexOf(`<intent>${REQUEST.intent}</intent>`)).toBeGreaterThan(end);
    expect(text.indexOf('<reading>')).toBeGreaterThan(end);
    expect(text).toContain(`- Rara's point (p3, "they read the post, not the conversation"): Tools miss the thread.`);
    expect(text).toContain('- The screenshot (an image in p3): A generic reply four seconds later.');
    expect(text).not.toContain('Timing');
    expect(complete.calls[0].system).toContain('<reading>...</reading>');
  });

  it('cleans what the model wrote: no leading mention, no wrapping quotes, 280 at most, no repeats', async () => {
    const long = `${'Reading first matters. '.repeat(20)}End.`;
    const complete = fakeComplete([drafts('@rarabuilds @bimawks Read the thread first.', '"Wrong reading, wrong reply."', long, 'Read the thread first.')]);
    const { drafts: out } = await draftRepliesWith(deps(complete, { slop: fakeSlop() }), config(), input(), NOW);
    expect(out.map((d) => d.text).slice(0, 2)).toEqual(['Read the thread first.', 'Wrong reading, wrong reply.']);
    expect(out[2].text.length).toBeLessThanOrEqual(280);
    expect(out[2].text.endsWith('.')).toBe(true);
    expect(out).toHaveLength(3);
  });

  it('keeps quotes that belong to the reply', () => {
    expect(finishReply('"Great" is overused, "fine" is not')).toBe('"Great" is overused, "fine" is not');
  });

  it('fails clearly when the model sends no drafts', async () => {
    const complete = fakeComplete([JSON.stringify({ drafts: [] })]);
    await expect(draftRepliesWith(deps(complete, { slop: fakeSlop() }), config(), input(), NOW)).rejects.toMatchObject({ kind: 'other' });
  });
});

describe('redraftOne and trySample', () => {
  it('asks for one draft different from the ones the user has', async () => {
    const complete = fakeComplete([drafts('A fresh angle on it.')]);
    const draft = await redraftOneWith(deps(complete, { slop: fakeSlop() }), config(), { ...input(), avoid: [CLEAN, 'Second draft'] }, NOW);
    expect(draft).toMatchObject({ text: 'A fresh angle on it.', slop: { checked: true } });
    const text = promptText(complete.calls[0]);
    expect(text).toContain(`<avoid>\n- ${CLEAN}\n- Second draft\n</avoid>`);
    expect(complete.calls[0].system).toContain('with exactly 1 draft.');
  });

  it('returns a sample with an exact highlight, through the anti-slop pass', async () => {
    const complete = fakeComplete([
      JSON.stringify({ text: "Same lesson here. Otherwise you're answering a post nobody wrote.", highlight: "otherwise you're answering a post nobody wrote" }),
    ]);
    const result = await trySampleWith(deps(complete, { slop: fakeSlop(RULES) }), config(), VOICE, 'AI reply tools keep failing.', NOW);
    expect(result).toEqual({
      text: "Same lesson here. Otherwise you're answering a post nobody wrote.",
      highlight: "Otherwise you're answering a post nobody wrote",
      slop: { checked: true, rewritten: false, fixed: [], remaining: [] },
    });
    expect(complete.calls[0].system).toContain('{"text":"...","highlight":"..."}');
  });

  it('drops a highlight that is not in the sample', async () => {
    const complete = fakeComplete([JSON.stringify({ text: 'Short reply.', highlight: 'something else' })]);
    const result = await trySampleWith(deps(complete, { slop: fakeSlop() }), config(), VOICE, 'A post.', NOW);
    expect(result.highlight).toBeUndefined();
  });
});
