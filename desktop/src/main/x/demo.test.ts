import { describe, expect, it } from 'vitest';
import { DEMO_ACCOUNT, DEMO_ANCESTORS, DEMO_POSTS } from '../demo-data';
import { demoCapture, demoColumnPage, demoComposeQuery, demoConversation, demoOwnPosts, demoReply, demoSnowflake, encodeDemoPage, type DemoPage } from './demo';
import { snowflakeDate } from './parse';

const NOW = Date.parse('2026-10-31T09:00:00Z');
const column = (kind: DemoPage['kind'], param?: string) => ({ id: `${kind}-col`, kind, title: kind, param });

describe('demoColumnPage', () => {
  it('shows the queue posts from that kind of column, plus ordinary posts, newest first', () => {
    const page = demoColumnPage(column('for-you'), NOW);
    const queued = DEMO_POSTS.filter((p) => p.sources.some((s) => s.kind === 'for-you')).map((p) => p.id);
    expect(queued.length).toBeGreaterThan(0);
    expect(page.cards.map((c) => c.id)).toEqual(expect.arrayContaining(queued));
    expect(page.cards.length).toBeGreaterThan(queued.length);
    const times = page.cards.map((c) => Date.parse(c.at));
    expect([...times].sort((a, b) => b - a)).toEqual(times);
  });

  it('never mixes in posts from other columns', () => {
    const page = demoColumnPage(column('mentions'), NOW);
    const ids = new Set(page.cards.map((c) => c.id));
    expect(ids.has('1985100000000000102')).toBe(true);
    expect(ids.has('1985100000000000107')).toBe(true);
    expect(ids.has('1985100000000000101')).toBe(false);
  });

  it('gives every card a status id the preload can read, and never a queue id twice', () => {
    for (const kind of ['for-you', 'following', 'mentions', 'list', 'search'] as const) {
      const page = demoColumnPage(column(kind, kind === 'search' ? 'reply tools' : undefined), NOW);
      expect(page.cards.length).toBeGreaterThan(0);
      for (const c of page.cards) expect(c.id).toMatch(/^\d{1,25}$/);
      expect(new Set(page.cards.map((c) => c.id)).size).toBe(page.cards.length);
    }
  });

  it('shows the demo user their own posts on their profile', () => {
    const page = demoColumnPage(column('profile', `@${DEMO_ACCOUNT.handle}`), NOW);
    expect(page.cards.length).toBeGreaterThanOrEqual(5);
    expect(page.cards.every((c) => c.handle === DEMO_ACCOUNT.handle && c.tone === 0)).toBe(true);
  });

  it('round-trips through the URL fragment', () => {
    const page = demoColumnPage(column('list', '1580000000000000000'), NOW);
    const hash = encodeDemoPage(page);
    expect(hash.startsWith('d=')).toBe(true);
    expect(JSON.parse(decodeURIComponent(hash.slice(2)))).toEqual(JSON.parse(JSON.stringify(page)));
  });
});

describe('demoCapture', () => {
  it('feeds "Learn from my posts" from the demo user’s profile only', () => {
    const posts = demoCapture({ id: 'me', kind: 'profile', param: DEMO_ACCOUNT.handle }, NOW);
    expect(posts.length).toBeGreaterThanOrEqual(5);
    for (const p of posts) {
      expect(p.author.id).toBe(DEMO_ACCOUNT.id);
      expect(p.sources).toEqual([{ kind: 'profile', columnId: 'me' }]);
    }
    expect(demoCapture({ id: 'x', kind: 'profile', param: 'rarabuilds' }, NOW)).toEqual([]);
    expect(demoCapture({ id: 'x', kind: 'for-you' }, NOW)).toEqual([]);
  });

  it('includes Ade’s post from the seeded thread', () => {
    const own = demoOwnPosts(NOW);
    const seeded = Object.values(DEMO_ANCESTORS).flat().filter((p) => p.author.id === DEMO_ACCOUNT.id);
    expect(own.map((p) => p.id)).toEqual(expect.arrayContaining(seeded.map((p) => p.id)));
  });
});

describe('demoConversation', () => {
  it('gives the seeded thread, complete', () => {
    const c = demoConversation('1985100000000000101');
    expect(c?.complete).toBe(true);
    expect(c?.focal.id).toBe('1985100000000000101');
    expect(c?.ancestors.map((p) => p.id)).toEqual(DEMO_ANCESTORS['1985100000000000101'].map((p) => p.id));
    expect(demoConversation('1985100000000000103')?.ancestors).toEqual([]);
    expect(demoConversation('404')).toBeNull();
  });
});

describe('demoReply', () => {
  it('looks like what X would confirm', () => {
    const target = DEMO_POSTS[0];
    const reply = demoReply(target, '  Agreed.\u200B Read the thread first.  ', NOW);
    expect(reply).toMatchObject({
      text: 'Agreed. Read the thread first.',
      author: { id: DEMO_ACCOUNT.id, handle: DEMO_ACCOUNT.handle },
      inReplyTo: { id: target.id, handle: target.author.handle },
      conversationId: target.conversationId,
      url: `https://x.com/${DEMO_ACCOUNT.handle}/status/${reply.id}`,
    });
    expect(snowflakeDate(reply.id, NOW)).toBe(new Date(NOW).toISOString());
    expect(demoSnowflake(NOW, 1)).not.toBe(demoSnowflake(NOW, 0));
  });

  it('builds the composer query', () => {
    const q = demoComposeQuery(DEMO_POSTS[0], 'Draft');
    expect(q).toMatchObject({ in_reply_to: DEMO_POSTS[0].id, text: 'Draft', handle: 'rarabuilds', name: 'Rara Prameswari', tone: '1' });
  });
});
