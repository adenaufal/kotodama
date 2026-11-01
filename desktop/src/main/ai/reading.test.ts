import { describe, expect, it } from 'vitest';
import { AiError } from './errors';
import { findQuote, readWith } from './reading';
import { NOW, RARA_TEXT, config, deps, failingImage, fakeComplete, raraConversation } from './test-fixtures';

const FOCAL = '1985100000000000101';
const BIMA = '1985099000000000002';

function answer(notes: unknown[], extra: Record<string, unknown> = {}): string {
  return JSON.stringify({ gist: 'Tools read the post, not the thread.', tone: 'dry', language: 'en', notes, ...extra });
}

describe('quote validation', () => {
  it('keeps an exact substring as is', () => {
    expect(findQuote(RARA_TEXT, 'they read the post, not the conversation')).toBe('they read the post, not the conversation');
  });

  it('swaps in the real substring for a case- or whitespace-different quote', () => {
    expect(findQuote(RARA_TEXT, 'They read the post,  NOT the\nconversation')).toBe('they read the post, not the conversation');
    expect(findQuote("It's here", 'it\u{2019}s here')).toBe("It's here");
  });

  it('rejects quotes that are not in the text, or too short to mean anything', () => {
    expect(findQuote(RARA_TEXT, 'they read the whole thread')).toBeNull();
    expect(findQuote(RARA_TEXT, 'AI')).toBeNull();
    expect(findQuote(RARA_TEXT, '...')).toBeNull();
  });

  it('anchors notes on the real text, falls back to the right post, and downgrades the rest to post notes', async () => {
    const complete = fakeComplete([
      answer([
        { kind: 'text', post: 'p3', quote: '"They read the post, not the conversation"', title: 'The point:', body: 'Tools answer the last post.' },
        { kind: 'text', post: 'p3', quote: 'answering the last post', title: 'Bima', body: 'Bima saw the same thing.' },
        { kind: 'text', post: 'p3', quote: 'something nobody wrote', title: 'Invented', body: 'Not in the text.' },
      ]),
    ]);
    const r = await readWith(deps(complete), config(), raraConversation(), undefined, NOW);
    expect(r.notes[0]).toMatchObject({ id: 'n1', title: 'The point', anchor: { kind: 'text', postId: FOCAL, quote: 'they read the post, not the conversation' } });
    // Quoted from Bima's post although the model cited the focal post.
    expect(r.notes[1].anchor).toEqual({ kind: 'text', postId: BIMA, quote: 'answering the last post' });
    expect(r.notes[2].anchor).toEqual({ kind: 'post', postId: FOCAL });
  });
});

describe('readConversation', () => {
  it('keeps at most 3 text/post notes plus one per image read, with stable ids', async () => {
    const complete = fakeComplete([
      answer([
        { kind: 'text', post: 'p3', quote: 'one boring reason', title: 'A', body: 'a' },
        { kind: 'image', image: 1, title: 'The screenshot', body: 'A generic reply four seconds after a long thread.' },
        { kind: 'post', post: 'p2', title: 'The setup', body: 'Bima asked which tool handled threads.' },
        { kind: 'image', image: 1, title: 'Again', body: 'A second note on the same image.' },
        { kind: 'image', image: 2, title: 'Ghost', body: 'There is no image 2.' },
        { kind: 'text', post: 'p3', quote: 'in the wild', title: 'C', body: 'c' },
        { kind: 'text', post: 'p3', quote: 'AI reply tools', title: 'D', body: 'd' },
      ]),
    ]);
    const r = await readWith(deps(complete), config(), raraConversation(), undefined, NOW);
    expect(r.notes.map((n) => n.id)).toEqual(['n1', 'n2', 'n3', 'n4']);
    expect(r.notes.map((n) => n.anchor.kind)).toEqual(['text', 'image', 'post', 'text']);
    expect(r.notes[1].anchor).toEqual({ kind: 'image', postId: FOCAL, index: 0 });
    expect(r.notes[2].anchor).toEqual({ kind: 'post', postId: BIMA });
    expect(r).toMatchObject({ imagesRead: 1, imageStatus: 'read', language: 'en', model: 'claude-haiku-5-5' });
    expect(r.notes.some((n) => n.anchor.kind === 'stats')).toBe(false);
  });

  it('leaves the timing note to core', async () => {
    const complete = fakeComplete([answer([{ kind: 'post', post: 'p3', title: 'Timing', body: '18 replies in 12 minutes.' }])]);
    const r = await readWith(deps(complete), config(), raraConversation(), undefined, NOW);
    expect(r.notes).toEqual([]);
  });

  it('trims titles to 3 words and bodies to 140 characters', async () => {
    const complete = fakeComplete([answer([{ kind: 'text', post: 'p3', quote: 'one boring reason', title: 'The main point here is', body: 'word '.repeat(60) }])]);
    const r = await readWith(deps(complete), config(), raraConversation(), undefined, NOW);
    expect(r.notes[0].title).toBe('The main point');
    expect(r.notes[0].body.length).toBeLessThanOrEqual(140);
  });

  it('sends the images it loaded, labelled, before the text', async () => {
    const complete = fakeComplete([answer([])]);
    await readWith(deps(complete), config(), raraConversation(), undefined, NOW);
    const parts = complete.calls[0].parts;
    expect(parts.map((p) => p.type)).toEqual(['text', 'image', 'text']);
    expect(parts[0]).toEqual({ type: 'text', text: 'Image 1, from p3:' });
    expect(complete.calls[0].cue).toMatchObject({ task: 'read', attached: [{ n: 1, postId: FOCAL, index: 0 }] });
  });

  it('reads text-only with imageStatus failed when the images do not load', async () => {
    const complete = fakeComplete([answer([{ kind: 'image', image: 1, title: 'Hallucinated', body: 'An image it never saw.' }])]);
    const r = await readWith(deps(complete, { loadImage: failingImage }), config(), raraConversation(), undefined, NOW);
    expect(complete.calls[0].parts.every((p) => p.type === 'text')).toBe(true);
    expect(complete.calls[0].parts.map((p) => (p.type === 'text' ? p.text : '')).join('')).toContain("couldn't be loaded");
    expect(r).toMatchObject({ imagesRead: 0, imageStatus: 'failed', notes: [] });
  });

  it('retries without images when the provider rejects them, and never throws for that', async () => {
    const complete = fakeComplete([new AiError('Claude could not process the image.', 'other'), answer([])]);
    const r = await readWith(deps(complete), config(), raraConversation(), undefined, NOW);
    expect(complete.calls).toHaveLength(2);
    expect(complete.calls[1].parts.some((p) => p.type === 'image')).toBe(false);
    expect(r).toMatchObject({ imagesRead: 0, imageStatus: 'failed' });
  });

  it('does not retry key, quota or network errors', async () => {
    const complete = fakeComplete([new AiError("Claude didn't accept your API key.", 'key')]);
    await expect(readWith(deps(complete), config(), raraConversation(), undefined, NOW)).rejects.toMatchObject({ kind: 'key' });
    expect(complete.calls).toHaveLength(1);
  });

  it('reports no images for a text-only thread and falls back to X\'s language code', async () => {
    const complete = fakeComplete([JSON.stringify({ gist: 'g', notes: [] })]);
    const c = raraConversation({ media: [], lang: 'in', text: 'Bisa baca thread yang campur Indo-Inggris nggak?' });
    const r = await readWith(deps(complete), config(), c, undefined, NOW);
    expect(r).toMatchObject({ imagesRead: 0, imageStatus: 'none', language: 'id' });
  });
});
