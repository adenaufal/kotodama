import { afterEach, describe, expect, it, vi } from 'vitest';
import { xLength } from '@shared/format';
import type { Conversation, DraftRequest } from '@shared/types';
import { DEMO_ACCOUNT, DEMO_ANCESTORS, DEMO_POSTS } from '../demo-data';
import { slopKit } from './deps';
import { DEMO_SCRIPTS, GENERIC_SCRIPTS } from './demo-scripts';
import { demoDeps, demoLatency } from './demo';
import { draftRepliesWith, redraftOneWith, trySampleWith } from './drafting';
import { draftReplies, readConversation } from './index';
import { readWith } from './reading';
import { VOICE, config, fakeSlop, type FakeRule } from './test-fixtures';
import { proposeVoiceWith } from './voice';

const RARA_DRAFT_1 =
  'Agreed. The last post is usually the least informative part of a thread. What worked for us: read the whole thread and the screenshots first, show that reading, then draft. Wrong reading, wrong reply.';

const instant = async (_ms: number, signal?: AbortSignal) => {
  if (signal?.aborted) throw Object.assign(new Error('Stopped.'), { name: 'AbortError' });
};

const demo = config({ demo: true, apiKey: 'demo' });

function conversation(id: string): Conversation {
  const focal = DEMO_POSTS.find((p) => p.id === id);
  if (!focal) throw new Error(`no demo post ${id}`);
  return { focal, ancestors: DEMO_ANCESTORS[id] ?? [], authorThread: [], complete: true };
}

const request = (postId: string, intent = 'setuju. ceritain pengalaman: baca thread + gambar dulu baru nulis. santai, jangan jualan'): DraftRequest => ({
  postId,
  intent,
  tone: 'casual',
  length: 'medium',
  voiceId: VOICE.id,
});

const SLOP_TELLS: FakeRule[] = [
  { ruleId: 'opener', label: 'chat opener', pattern: /^(?:Great point!|Great question!|Absolutely!|Pertanyaan bagus!|Insight yang sangat menarik!)/, severity: 'hard' },
  { ruleId: 'hype', label: '"game-changer"', pattern: /game-changer/i, severity: 'hard' },
  { ruleId: 'id-cliche', label: 'era digital', pattern: /era digital|terima kasih atas|tentu saja|semoga (?:sukses|membantu|bermanfaat)/i, severity: 'hard' },
  { ruleId: 'dash', label: 'em dash', pattern: /\u{2014}/u, severity: 'soft', fix: ',' },
];

afterEach(() => vi.restoreAllMocks());

describe('demo mode through the public API', () => {
  it("drafts Rara's post offline in a second or two, anti-slop rewrite included", async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const started = Date.now();
    const { drafts, model } = await draftReplies(demo, { conversation: conversation('1985100000000000101'), request: request('1985100000000000101'), voice: VOICE });
    const elapsed = Date.now() - started;
    expect(drafts[0].text).toBe(RARA_DRAFT_1);
    expect(drafts[0].note).toBe("No product pitch, as you asked. Keeps Rara's dry tone.");
    expect(drafts).toHaveLength(3);
    expect(model).toBe(demo.writingModel);
    expect(elapsed).toBeGreaterThanOrEqual(590);
    // Drafting (700-850 ms) plus the rewrite pass the real scanner triggers on
    // draft 2's planted opener (250-350 ms per call).
    expect(elapsed).toBeLessThan(2500);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('reads with margin notes and an image note, without fetching the placeholder photo', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    let requests = 0;
    const reading = await readConversation({ ...demo, onRequest: () => requests++ }, conversation('1985100000000000101'), DEMO_ACCOUNT);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(requests).toBe(0);
    expect(reading.notes).toEqual([
      {
        id: 'n1',
        anchor: { kind: 'text', postId: '1985100000000000101', quote: 'they read the post, not the conversation' },
        title: "Rara's point",
        body: 'Tools answer the last post and miss the thread around it.',
      },
      {
        id: 'n2',
        anchor: { kind: 'image', postId: '1985100000000000101', index: 0 },
        title: 'The screenshot',
        body: 'A "great point!!" reply four seconds after a seven-post thread. That\'s the joke.',
      },
    ]);
    expect(reading).toMatchObject({ imagesRead: 1, imageStatus: 'read', language: 'en', tone: 'dry, a little wry' });
  });

  it('stops at once on abort', async () => {
    const ac = new AbortController();
    const started = Date.now();
    const pending = draftReplies({ ...demo, signal: ac.signal }, { conversation: conversation('1985100000000000101'), request: request('1985100000000000101'), voice: VOICE });
    setTimeout(() => ac.abort(), 30);
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(Date.now() - started).toBeLessThan(400);
  });
});

describe('demo answers', () => {
  it('keeps latency deterministic and a whole draft, rewrite included, within 600-1200 ms', () => {
    const view = { posts: [], focal: { text: 'x' }, complete: true } as never;
    const draft = demoLatency({ task: 'draft', view, request: request('x'), voice: VOICE, count: 3, avoid: [] });
    expect(draft).toBe(demoLatency({ task: 'draft', view, request: request('x'), voice: VOICE, count: 3, avoid: [] }));
    const rewrite = demoLatency({ task: 'rewrite', items: [{ id: 'd2', text: 'x' }] });
    expect(draft).toBeGreaterThanOrEqual(600);
    expect(draft + rewrite).toBeLessThanOrEqual(1200);
    const read = demoLatency({ task: 'read', view, attached: [] });
    expect(read).toBeGreaterThanOrEqual(600);
    expect(read).toBeLessThanOrEqual(1200);
  });

  it('lets the anti-slop pass visibly fix the planted draft', async () => {
    const d = demoDeps(fakeSlop(SLOP_TELLS), instant);
    const { drafts } = await draftRepliesWith(d, demo, { conversation: conversation('1985100000000000101'), request: request('1985100000000000101'), voice: VOICE });
    expect(drafts[0].text).toBe(RARA_DRAFT_1);
    expect(drafts[1].text).toBe('Same thing we saw. Once the tool read the whole thread and the screenshots, the replies stopped sounding like they had skipped it.');
    expect(drafts[1].slop).toMatchObject({ checked: true, rewritten: true, remaining: [] });
    expect(drafts[1].slop.original).toMatch(/^Great point! This is a game-changer \u{2014}/u);
    expect(drafts[1].slop.fixed.map((m) => m.ruleId).sort()).toEqual(['dash', 'hype', 'opener']);
  });

  it('runs with the shared anti-slop module as it is today', async () => {
    const { drafts } = await draftRepliesWith(demoDeps(slopKit, instant), demo, { conversation: conversation('1985100000000000101'), request: request('1985100000000000101'), voice: VOICE });
    expect(drafts[0].text).toBe(RARA_DRAFT_1);
    expect(drafts.every((x) => x.slop.checked)).toBe(true);
  });

  it("answers Lukman's Indonesian question in informal Indonesian, with a note on the user's own post", async () => {
    const d = demoDeps(fakeSlop(SLOP_TELLS), instant);
    const c = conversation('1985100000000000102');
    const reading = await readWith(d, demo, c, DEMO_ACCOUNT);
    expect(reading.notes[0]).toMatchObject({ title: 'The ask', anchor: { kind: 'text', quote: 'thread yang campur Indo-Inggris' } });
    expect(reading.notes[1]).toMatchObject({ title: 'Your post', anchor: { kind: 'post', postId: c.ancestors[0].id } });
    expect(reading).toMatchObject({ language: 'id', imageStatus: 'none' });
    const { drafts } = await draftRepliesWith(d, demo, { conversation: c, request: request(c.focal.id, 'jawab bisa'), voice: VOICE });
    expect(drafts.map((x) => x.text)).toEqual([
      'Bisa. Kotodama baca seluruh thread dulu, termasuk yang campur Indo-Inggris, terus balasannya ngikutin bahasa post-nya. Post campur, balasannya juga campur.',
      'Bisa kok. Thread campuran tetap dibaca utuh, dan balasannya ikut bahasa post yang lo balas.',
      'Bisa. Coba buka satu thread dari timeline lo, liat bacaannya di samping, baru nilai sendiri.',
    ]);
  });

  it('gives every demo post a believable reading and three drafts', async () => {
    const d = demoDeps(fakeSlop(SLOP_TELLS), instant);
    for (const p of DEMO_POSTS) {
      const c = conversation(p.id);
      const reading = await readWith(d, demo, c, DEMO_ACCOUNT);
      const quotes = reading.notes.filter((n) => n.anchor.kind === 'text');
      expect(quotes.length, p.id).toBeGreaterThan(0);
      for (const n of quotes) if (n.anchor.kind === 'text') expect(p.text).toContain(n.anchor.quote);
      expect(reading.gist, p.id).toBeTruthy();
      const { drafts } = await draftRepliesWith(d, demo, { conversation: c, request: request(p.id, 'santai aja'), voice: VOICE });
      expect(drafts, p.id).toHaveLength(3);
      expect(drafts.filter((x) => x.slop.rewritten), p.id).toHaveLength(1);
    }
  });

  it('replaces one draft with one the user does not have yet', async () => {
    const d = demoDeps(fakeSlop(SLOP_TELLS), instant);
    const input = { conversation: conversation('1985100000000000101'), request: request('1985100000000000101'), voice: VOICE };
    const { drafts } = await draftRepliesWith(d, demo, input);
    const fresh = await redraftOneWith(d, demo, { ...input, avoid: drafts.map((x) => x.text) });
    expect(drafts.map((x) => x.text)).not.toContain(fresh.text);
    expect(fresh.text).toBe('The screenshot says it: four seconds is not enough time to have read seven posts.');
    expect(fresh.slop.rewritten).toBe(true);
  });

  it('drafts the prototype sample for Try it, with its highlight', async () => {
    const result = await trySampleWith(demoDeps(slopKit, instant), demo, VOICE, DEMO_POSTS[0].text);
    expect(result.text).toBe("Same lesson here. What worked for us: read the whole thread and the screenshots before drafting. Otherwise you're answering a post nobody wrote.");
    expect(result.highlight).toBe("Otherwise you're answering a post nobody wrote.");
  });

  it('proposes a voice from the posts it was given', async () => {
    const own = DEMO_POSTS.slice(0, 5).map((p) => ({ ...p, author: { ...p.author, id: DEMO_ACCOUNT.id, handle: DEMO_ACCOUNT.handle } }));
    const proposal = await proposeVoiceWith(demoDeps(slopKit, instant), demo, own, DEMO_ACCOUNT);
    expect(proposal.summary).toMatch(/^You write (?:short|mid-length|long) (?:replies|posts) \(median \d+ characters\), .+, and avoid hype words\.$/);
    expect(proposal.voice.examples).toHaveLength(3);
    for (const e of proposal.voice.examples) expect(own.map((p) => p.text)).toContain(e);
    expect(proposal.basedOn).toBe(5);
  });
});

describe('demo copy', () => {
  const scripts = [...DEMO_SCRIPTS, GENERIC_SCRIPTS.en, GENERIC_SCRIPTS.id];

  it('fits X and the margin', () => {
    for (const s of scripts) {
      for (const d of [...s.drafts, ...s.more]) {
        expect(xLength(d.text), d.text).toBeLessThanOrEqual(280);
        if (d.slop) expect(xLength(d.slop), d.slop).toBeLessThanOrEqual(280);
      }
      for (const n of s.notes) expect(n.body.length, n.body).toBeLessThanOrEqual(140);
      if (s.image) expect(s.image.body.length).toBeLessThanOrEqual(140);
      expect(s.drafts.filter((d) => d.slop), s.key).toHaveLength(1);
      expect(s.more.every((d) => d.slop), s.key).toBe(true);
      for (const sample of Object.values(s.sample ?? {})) expect(sample.text).toContain(sample.highlight);
    }
  });

  it('quotes every demo post exactly', () => {
    for (const s of DEMO_SCRIPTS) {
      const p = DEMO_POSTS.find((x) => s.match.test(x.text));
      expect(p, s.key).toBeDefined();
      for (const n of s.notes) if (n.quote) expect(p!.text).toContain(n.quote);
    }
  });

  it('never guesses anyone\'s gender', () => {
    const copy = JSON.stringify(scripts);
    expect(copy).not.toMatch(/\b(?:he|she|him|his|her|hers|himself|herself)\b/i);
  });
});
