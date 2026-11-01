import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES } from '@shared/defaults';
import type { Post, QueueItem, QueueRules } from '@shared/types';
import { matchTopic, rankPost, rankPosts, summarize, type RankContext } from './rank';

const NOW = Date.parse('2026-10-31T10:00:00Z');

function post(over: Partial<Post> & { id: string }): Post {
  return {
    url: `https://x.com/someone/status/${over.id}`,
    author: { id: 'u1', handle: 'rarabuilds', name: 'Rara Prameswari' },
    text: 'AI reply tools keep failing for one boring reason: they read the post, not the conversation.',
    createdAt: new Date(NOW - 12 * 60e3).toISOString(),
    metrics: { replies: 18, reposts: 42, likes: 310, quotes: 3 },
    media: [],
    links: [],
    mentions: [],
    capturedAt: new Date(NOW).toISOString(),
    sources: [{ kind: 'for-you', columnId: 'for-you' }],
    lang: 'en',
    ...over,
  };
}

function ctx(rules: Partial<QueueRules> = {}, previous: QueueItem[] = []): RankContext {
  return {
    rules: { ...DEFAULT_RULES, topics: ['AI tools', 'Design systems', 'Indonesian startups'], ...rules },
    viewer: { id: 'me', handle: 'adenaufal' },
    now: NOW,
    previous: new Map(previous.map((i) => [i.postId, i])),
    pausedColumns: new Set(),
  };
}

describe('matchTopic', () => {
  it('needs both words of a two-word topic', () => {
    expect(matchTopic('AI reply tools keep failing', ['AI tools'])).toBe('AI tools');
    expect(matchTopic('AI is everywhere', ['AI tools'])).toBeNull();
  });
  it('matches by prefix for longer words and supports alternatives', () => {
    expect(matchTopic('Startup di Indonesia susah dapet user', ['Indonesian startups'])).toBe('Indonesian startups');
    expect(matchTopic('Our new design system docs', ['Design systems'])).toBe('Design systems');
    expect(matchTopic('Running an LLM locally', ['AI tools, LLM'])).toBe('AI tools, LLM');
  });
  it('does not match short words inside other words', () => {
    expect(matchTopic('Said the aid worker', ['AI tools'])).toBeNull();
  });
});

describe('rankPost', () => {
  it('leaves out your own posts, giveaways and 300+ reply threads', () => {
    expect(rankPost(post({ id: '1', author: { id: 'me', handle: 'adenaufal', name: 'Ade' } }), ctx())).toBeNull();
    expect(rankPost(post({ id: '2', text: 'GIVEAWAY! Retweet and follow to win a keyboard' }), ctx())).toBeNull();
    expect(rankPost(post({ id: '3', metrics: { replies: 450, reposts: 1, likes: 1, quotes: 0 } }), ctx())).toBeNull();
  });

  it('leaves out posts older than the freshness window', () => {
    const old = post({ id: '4', createdAt: new Date(NOW - 7 * 3.6e6).toISOString() });
    expect(rankPost(old, ctx({ freshness: '6h' }))).toBeNull();
    expect(rankPost(old, ctx({ freshness: '24h' }))).not.toBeNull();
  });

  it('filters by language', () => {
    const id = post({ id: '5', lang: 'in', text: 'Lagi bandingin Electron vs Tauri buat app internal.' });
    expect(rankPost(id, ctx({ languages: 'en' }))).toBeNull();
    expect(rankPost(id, ctx({ languages: 'id' }))).not.toBeNull();
  });

  it('puts questions asked to you first', () => {
    const asked = post({
      id: '6',
      lang: 'in',
      author: { id: 'u5', handle: 'lukmanhkm', name: 'Lukman Hakim' },
      text: '@adenaufal Bisa baca thread yang campur Indo-Inggris nggak?',
      mentions: ['adenaufal'],
      metrics: { replies: 1, reposts: 0, likes: 4, quotes: 0 },
    });
    const items = rankPosts([post({ id: '7' }), asked], ctx());
    expect(items[0].postId).toBe('6');
    expect(items[0].summary).toBe('Asked you directly');
  });

  it('explains a topic match on a fresh post', () => {
    const item = rankPost(post({ id: '8' }), ctx())!;
    expect(item.reasons.map((r) => r.code)).toEqual(expect.arrayContaining(['topic', 'fresh']));
    expect(item.summary).toBe('Your topic, and still early');
  });

  it('keeps skipped posts skipped', () => {
    const skipped: QueueItem = { postId: '9', score: 1, reasons: [], summary: '', source: 'for-you', state: 'skipped', addedAt: new Date(NOW).toISOString() };
    expect(rankPost(post({ id: '9' }), ctx({}, [skipped]))?.state).toBe('skipped');
  });

  it('ignores what paused columns loaded', () => {
    const c = ctx();
    c.pausedColumns.add('for-you');
    expect(rankPost(post({ id: '10' }), c)).toBeNull();
  });
});

describe('summarize', () => {
  it('falls back to the source', () => {
    expect(summarize([], 'mentions')).toBe('From Mentions');
  });
});
