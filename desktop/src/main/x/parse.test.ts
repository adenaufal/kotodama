import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Post } from '@shared/types';
import { conversationFrom, parseConversation, parseCreateTweet, parseResponse, parseUser, parseXDate, snowflakeDate } from './parse';

// The fixtures (__fixtures__/*.json, written by __fixtures__/generate.mjs) are
// synthetic, in X's 2025-2026 GraphQL shapes. User objects follow the 2026
// shape (no legacy block), checked against live x.com responses on 2026-10-31;
// one author keeps the older legacy shape. Their "now" is Sat Oct 31 2026
// 09:00 UTC, and every id is a snowflake for "this many minutes before now"
// (see `snow`).
const BASE = Date.UTC(2026, 9, 31, 9, 0, 0);
const NOW = new Date(BASE + 60_000);
const snow = (minutes: number, seq = 0) => (((BigInt(BASE - minutes * 60_000) - 1288834974657n) << 22n) | BigInt(seq)).toString();
const iso = (minutes: number) => new Date(BASE - minutes * 60_000).toISOString();
const fixture = (name: string): unknown => JSON.parse(readFileSync(new URL(`./__fixtures__/${name}`, import.meta.url), 'utf8'));

function find(posts: Post[], id: string): Post {
  const post = posts.find((p) => p.id === id);
  if (!post) throw new Error(`post ${id} is missing`);
  return post;
}

/** A minimal GraphQL tweet result, for one-off cases. */
function tweet(id: string, legacy: Record<string, unknown>, user: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    __typename: 'Tweet',
    rest_id: id,
    core: { user_results: { result: { __typename: 'User', rest_id: '42', core: { screen_name: 'someone', name: 'Someone' }, ...user } } },
    legacy: { created_at: 'Sat Oct 31 08:00:00 +0000 2026', reply_count: 0, retweet_count: 0, favorite_count: 0, quote_count: 0, ...legacy },
  };
}

describe('parseResponse: HomeTimeline', () => {
  const { posts, users } = parseResponse(fixture('home-timeline.json'), { now: NOW });

  it('keeps the timeline posts in order, without the ad or the deleted post', () => {
    expect(posts.map((p) => p.author.handle)).toEqual([
      'rarabuilds',
      'dimasarya_',
      'nadiaputri',
      'ayulestari',
      'sekarayu',
      'zhafir_dev',
      'lukmanhkm',
      'fajarnug',
      'rarabuilds',
      'bimawks',
    ]);
    expect(posts.some((p) => p.author.handle === 'acme_ads')).toBe(false);
    expect(users.some((u) => u.handle === 'acme_ads')).toBe(false);
  });

  it('reads a post with a photo: text, metrics, media, author, dates', () => {
    const id = snow(12, 1);
    const p = find(posts, id);
    expect(p).toMatchObject({
      url: `https://x.com/rarabuilds/status/${id}`,
      text: 'AI reply tools keep failing for one boring reason: they read the post, not the conversation. Q&A threads get it worst <3',
      lang: 'en',
      createdAt: iso(12),
      capturedAt: NOW.toISOString(),
      conversationId: id,
      links: [],
      mentions: [],
      sources: [],
    });
    expect(p.inReplyTo).toBeUndefined();
    expect(p.metrics).toEqual({ replies: 18, reposts: 42, likes: 310, quotes: 7, views: 12034, bookmarks: 25 });
    expect(p.media).toEqual([
      {
        kind: 'photo',
        url: 'https://pbs.twimg.com/media/GzRaRa01AAAbcde.jpg',
        alt: 'Screenshot: a seven-post thread answered with "Great point, totally agree" four seconds later',
        width: 1200,
        height: 675,
      },
    ]);
    expect(p.author).toEqual({
      id: '1500000000000000001',
      handle: 'rarabuilds',
      name: 'Rara Prameswari',
      avatar: 'https://pbs.twimg.com/profile_images/1500000000000000001/rara_normal.jpg',
      verified: false,
      followers: 8400,
      following: true,
      followsYou: true,
      protected: false,
    });
  });

  it('unwraps TweetWithVisibilityResults and reads the older user shape', () => {
    const p = find(posts, snow(25, 1));
    expect(p.text).toBe('Lagi bandingin Electron vs Tauri buat app internal. Di Windows RAM-nya ternyata beda tipis.');
    expect(p.lang).toBe('in');
    expect(p.author).toEqual({
      id: '1500000000000000002',
      handle: 'dimasarya_',
      name: 'Dimas Arya',
      avatar: 'https://pbs.twimg.com/profile_images/1500000000000000002/dimas_normal.jpg',
      verified: false,
      followers: 3100,
      following: true,
      followsYou: true,
    });
  });

  it('turns a repost into the reposted post, remembering who reposted it', () => {
    const p = find(posts, snow(64, 1));
    expect(p.text).toBe("Reply guys aren't the problem. Low-effort replies are. Say one specific thing, or keep scrolling.");
    expect(p.author).toMatchObject({ handle: 'nadiaputri', verified: true, following: true, followsYou: false });
    expect(p.repostedBy).toMatchObject({ handle: 'bimawks', name: 'Bima Wicaksana' });
    expect(p.metrics).toMatchObject({ replies: 140, reposts: 96, likes: 1900, views: 214000 });
    expect(posts.some((q) => q.id === snow(30, 1))).toBe(false);
  });

  it('reads a quote, and drops its permalink from the text and the links', () => {
    const p = find(posts, snow(41, 1));
    expect(p.text).toBe('This is the part nobody budgets for.');
    expect(p.links).toEqual([]);
    expect(p.quoted).toMatchObject({
      id: snow(125, 1),
      author: { handle: 'fajarnug' },
      text: '1/ Kenapa produk lokal susah dapet 100 user pertama? Thread pendek, dari tiga kali gagal launch.',
      createdAt: iso(125),
    });
    expect(p.quoted?.quoted).toBeUndefined();
  });

  it('reads a long post from note_tweet, with its links expanded', () => {
    const p = find(posts, snow(131, 1));
    expect(p.text.startsWith('Anyone using local AI tools for drafting? Latency still kills it for me past 8B.\n\nWhat I tried this month:\n- 3B on CPU')).toBe(true);
    expect(p.text).toContain('Notes and numbers: https://sekar.dev/local-llm-notes\n\n');
    expect(p.text.endsWith('Serius, aku penasaran.')).toBe(true);
    expect(p.text).not.toContain('t.co');
    expect(p.links).toEqual([{ url: 'https://sekar.dev/local-llm-notes', display: 'sekar.dev/local-llm-notes' }]);
  });

  it('strips control, bidi and tag characters from names', () => {
    expect(find(posts, snow(131, 1)).author.name).toBe('Sekar Ayu');
  });

  it('keeps video and GIF posters, and only https images on X hosts', () => {
    const p = find(posts, snow(35, 1));
    expect(p.text).toBe('Demo of the margin notes, recorded on Windows 11.');
    expect(p.media).toEqual([
      {
        kind: 'video',
        url: `https://pbs.twimg.com/amplify_video_thumb/${snow(35, 1)}/img/vZh4f1rDemo.jpg`,
        alt: 'Screen recording: the reading margin filling in while a thread loads',
        width: 1280,
        height: 720,
      },
      { kind: 'gif', url: 'https://pbs.twimg.com/tweet_video_thumb/GzGif0001.jpg', width: 480, height: 270 },
    ]);
    // Zhafir's avatar lives on another host, so it is dropped.
    expect(p.author.avatar).toBeUndefined();
  });

  it('reads a link card and expands the link in the text', () => {
    const p = find(posts, snow(47, 1));
    expect(p.text).toBe('Notes on reading threads before replying: https://lukman.id/notes/reading-threads');
    // NFKC turns X's "…" into three dots.
    expect(p.links).toEqual([{ url: 'https://lukman.id/notes/reading-threads', display: 'lukman.id/notes/reading-...' }]);
    expect(p.card).toEqual({ title: 'Reading threads before replying', domain: 'lukman.id', url: 'https://lukman.id/notes/reading-threads' });
  });

  it('shows an X Article as the post’s card, without its link', () => {
    const p = find(posts, snow(75, 1));
    expect(p.text).toBe('');
    expect(p.links).toEqual([]);
    expect(p.lang).toBe('zxx');
    expect(p.card).toEqual({ title: '100 user pertama: yang benar-benar berhasil', domain: 'x.com', url: `https://x.com/i/article/${snow(76, 4)}` });
  });

  it('hides the leading reply mentions but keeps the ones in the text', () => {
    const p = find(posts, snow(31, 1));
    expect(p.text).toBe('Curious which one handled threads. @nadiaputri said the same thing last week.');
    expect(p.mentions).toEqual(['nadiaputri']);
    expect(p.inReplyTo).toEqual({ id: snow(52, 1), handle: 'rarabuilds' });
    expect(p.conversationId).toBe(snow(52, 1));
  });

  it('collects users from modules as well as authors', () => {
    const handles = users.map((u) => u.handle);
    expect(handles).toEqual(expect.arrayContaining(['kiranaux', 'fajarnug', 'rarabuilds', 'bimawks', 'nadiaputri', 'dimasarya_']));
    expect(new Set(handles).size).toBe(handles.length);
  });
});

describe('parseConversation: TweetDetail', () => {
  const json = fixture('tweet-detail.json');

  it('finds the focal post, its ancestors oldest first, and the author’s own follow-ups', () => {
    const c = parseConversation(json, snow(12, 5), { now: NOW });
    expect(c).not.toBeNull();
    expect(c!.complete).toBe(true);
    expect(c!.focal).toMatchObject({
      id: snow(12, 5),
      text: "None of them, really. They read the post, not the conversation. Here's what that looks like in the wild.",
      inReplyTo: { id: snow(31, 5), handle: 'bimawks' },
      conversationId: snow(52, 5),
      mentions: [],
    });
    expect(c!.focal.media).toHaveLength(1);
    expect(c!.ancestors.map((p) => p.id)).toEqual([snow(52, 5), snow(31, 5)]);
    expect(c!.ancestors[1].text).toBe('Curious which one handled threads. Mine kept answering the last post as if the rest never happened.');
    // Rara's reply to Nadia is hers too, but not a continuation of the focal post.
    expect(c!.authorThread.map((p) => p.id)).toEqual([snow(11, 5), snow(10, 5)]);
  });

  it('is null when the post is not in the response', () => {
    expect(parseConversation(json, '1', { now: NOW })).toBeNull();
  });
});

describe('conversationFrom', () => {
  const at = (i: number) => new Date(BASE - (100 - i) * 60_000).toISOString();
  const make = (i: number, author = 'a', parent?: number): Post => ({
    id: String(1000 + i),
    url: `https://x.com/${author}/status/${1000 + i}`,
    author: { id: author, handle: author, name: author },
    text: `post ${i}`,
    createdAt: at(i),
    metrics: { replies: 0, reposts: 0, likes: 0, quotes: 0 },
    media: [],
    links: [],
    mentions: [],
    ...(parent === undefined ? {} : { inReplyTo: { id: String(1000 + parent) } }),
    capturedAt: at(100),
    sources: [],
  });

  it('keeps the 10 nearest ancestors, oldest first', () => {
    const chain = Array.from({ length: 15 }, (_, i) => make(i, i % 2 ? 'b' : 'a', i ? i - 1 : undefined));
    const c = conversationFrom(chain, '1014');
    expect(c!.ancestors.map((p) => p.id)).toEqual(Array.from({ length: 10 }, (_, i) => String(1004 + i)));
  });

  it('keeps at most 5 of the author’s follow-ups', () => {
    const thread = [make(0), ...Array.from({ length: 7 }, (_, i) => make(i + 1, 'a', i))];
    expect(conversationFrom(thread, '1000')!.authorThread.map((p) => p.id)).toEqual(['1001', '1002', '1003', '1004', '1005']);
  });

  it('survives a reply loop', () => {
    const a = make(1, 'a', 2);
    const b = make(2, 'b', 1);
    const c = conversationFrom([a, b], '1001');
    expect(c!.ancestors.map((p) => p.id)).toEqual(['1002']);
  });
});

describe('parseCreateTweet', () => {
  const json = fixture('create-tweet.json') as { data: { create_tweet: unknown } };

  it('reads the reply X confirmed', () => {
    const reply = parseCreateTweet(json, { now: NOW });
    expect(reply).toMatchObject({
      id: snow(1, 8),
      url: `https://x.com/adenaufal/status/${snow(1, 8)}`,
      text: 'Agreed. The last post is usually the least informative part of a thread.',
      inReplyTo: { id: snow(12, 5), handle: 'rarabuilds' },
      conversationId: snow(52, 5),
      mentions: [],
      author: { id: '1690000000000000001', handle: 'adenaufal', name: 'Ade' },
    });
  });

  it('reads long replies (CreateNoteTweet) too', () => {
    const note = { data: { notetweet_create: json.data.create_tweet } };
    expect(parseCreateTweet(note, { now: NOW })?.id).toBe(snow(1, 8));
  });

  it('is null when X refused the post', () => {
    expect(parseCreateTweet({ errors: [{ code: 187, message: 'Status is a duplicate.' }], data: {} })).toBeNull();
    expect(parseCreateTweet({ data: { create_tweet: { tweet_results: {} } } })).toBeNull();
  });
});

describe('parseResponse: NotificationsTimeline', () => {
  const { posts, users } = parseResponse(fixture('notifications-timeline.json'), { now: NOW });

  it('reads the mentions', () => {
    expect(posts.map((p) => p.author.handle)).toEqual(['lukmanhkm', 'zhafir_dev']);
    expect(posts[0]).toMatchObject({
      text: 'Bisa baca thread yang campur Indo-Inggris nggak? Timeline gue setengah-setengah.',
      inReplyTo: { id: snow(95, 1), handle: 'adenaufal' },
      mentions: [],
      lang: 'in',
    });
    expect(posts[1]).toMatchObject({
      text: '@adenaufal Kotodama udah bisa dipakai di Windows belum? Pengen coba buat balas thread kerjaan.',
      mentions: ['adenaufal'],
    });
    expect(posts[1].inReplyTo).toBeUndefined();
  });

  it('finds the signed-in user and the people in notifications', () => {
    expect(users.find((u) => u.id === '1690000000000000001')).toMatchObject({
      handle: 'adenaufal',
      name: 'Ade',
      avatar: 'https://pbs.twimg.com/profile_images/1690000000000000001/ade_normal.jpg',
    });
    expect(users.map((u) => u.handle)).toContain('ayulestari');
  });
});

describe('parseResponse: the older REST shape (globalObjects)', () => {
  const user = (id: string, handle: string, name: string) => ({
    id_str: id,
    screen_name: handle,
    name,
    profile_image_url_https: `https://pbs.twimg.com/profile_images/${id}/a_normal.jpg`,
    followers_count: 10,
    following: false,
    followed_by: true,
  });
  const base = { created_at: 'Sat Oct 31 08:00:00 +0000 2026', lang: 'in', reply_count: 0, retweet_count: 0, favorite_count: 1, quote_count: 0, entities: { urls: [], user_mentions: [] } };
  const json = {
    globalObjects: {
      tweets: {
        '200': { ...base, id_str: '200', user_id_str: '10', full_text: '@adenaufal kapan rilis?', display_text_range: [0, 23], conversation_id_str: '200' },
        '201': { ...base, id_str: '201', user_id_str: '11', full_text: 'RT @bimawks: Draft, sure. Post, never.', retweeted_status_id_str: '202' },
        '202': { ...base, id_str: '202', user_id_str: '12', full_text: 'Draft, sure. Post, never.' },
        '203': {
          ...base,
          id_str: '203',
          user_id_str: '10',
          full_text: 'Setuju https://t.co/QqQqQqQq01',
          display_text_range: [0, 30],
          quoted_status_id_str: '202',
          quoted_status_permalink: { url: 'https://t.co/QqQqQqQq01', expanded: 'https://twitter.com/bimawks/status/202', display: 'x.com/bimawks/sta...' },
        },
      },
      users: { '10': user('10', 'zhafir_dev', 'Zhafir'), '11': user('11', 'lukmanhkm', 'Lukman Hakim'), '12': user('12', 'bimawks', 'Bima Wicaksana') },
    },
    timeline: { id: 'Mentions-1', instructions: [] },
  };

  it('rebuilds posts, reposts and quotes from the id maps', () => {
    const { posts, users } = parseResponse(json, { now: NOW });
    expect(posts.map((p) => p.id)).toEqual(['200', '202', '203']);
    expect(posts[0]).toMatchObject({ text: '@adenaufal kapan rilis?', mentions: ['adenaufal'], author: { handle: 'zhafir_dev', followsYou: true } });
    expect(posts[1]).toMatchObject({ text: 'Draft, sure. Post, never.', author: { handle: 'bimawks' }, repostedBy: { handle: 'lukmanhkm' } });
    expect(posts[2]).toMatchObject({ text: 'Setuju', quoted: { id: '202' } });
    expect(users.map((u) => u.handle).sort()).toEqual(['bimawks', 'lukmanhkm', 'zhafir_dev']);
  });
});

describe('text rules', () => {
  const parse = (legacy: Record<string, unknown>) => parseResponse({ result: tweet('77', legacy) }, { now: NOW }).posts[0];

  it('decodes &amp; &lt; &gt; once, so "&amp;lt;" stays "&lt;"', () => {
    expect(parse({ full_text: 'a &amp; b &lt;c&gt; &amp;lt;' }).text).toBe('a & b <c> &lt;');
  });

  it('ignores a display range that would cut into words', () => {
    // Only reply mentions may be hidden at the start, only t.co links at the end.
    expect(parse({ full_text: 'Hello there, world', display_text_range: [6, 11] }).text).toBe('Hello there, world');
  });

  it('removes invisible and reordering characters from post text', () => {
    const p = parse({ full_text: 'safe\u202Etxt.exe\u202C \u{E0049}\u{E0067}nore\u200B me\u0007\r\nnext' });
    expect(p.text).toBe('safetxt.exe nore me\nnext');
  });

  it('caps very long text', () => {
    expect(parse({ full_text: 'x'.repeat(12_000) }).text.length).toBeLessThanOrEqual(10_000);
  });

  it('leaves out posts without an id or an author', () => {
    expect(parseResponse({ result: { __typename: 'Tweet', legacy: { full_text: 'no id' } } }).posts).toEqual([]);
    expect(parseResponse({ result: { __typename: 'Tweet', rest_id: '5', legacy: { full_text: 'no author' } } }).posts).toEqual([]);
  });

  it('falls back to the snowflake time when created_at is missing', () => {
    const id = snow(30, 3);
    const p = parseResponse({ result: { ...tweet(id, {}), legacy: { full_text: 'hi' } } }, { now: NOW }).posts[0];
    expect(p.createdAt).toBe(iso(30));
  });
});

describe('parseUser', () => {
  it('rejects anything that is not a usable user', () => {
    expect(parseUser(undefined)).toBeNull();
    expect(parseUser({ __typename: 'UserUnavailable', rest_id: '1' })).toBeNull();
    expect(parseUser({ __typename: 'User', rest_id: '1', core: { screen_name: 'not a handle' } })).toBeNull();
    expect(parseUser({ __typename: 'User', rest_id: 'abc', core: { screen_name: 'ok' } })).toBeNull();
  });

  it('falls back to the handle for an empty name', () => {
    expect(parseUser({ __typename: 'User', rest_id: '1', core: { screen_name: 'quiet', name: '\u200B' } })).toMatchObject({ handle: 'quiet', name: 'quiet' });
  });
});

describe('dates', () => {
  it('reads X dates with their offset', () => {
    expect(parseXDate('Sat Oct 31 09:48:30 +0000 2026')).toBe('2026-10-31T09:48:30.000Z');
    expect(parseXDate('Sat Oct 31 16:48:30 +0700 2026')).toBe('2026-10-31T09:48:30.000Z');
    expect(parseXDate('2026-10-31T09:48:30Z')).toBe('2026-10-31T09:48:30.000Z');
    expect(parseXDate('Sat Foo 31 09:48:30 +0000 2026')).toBeUndefined();
    expect(parseXDate('yesterday')).toBeUndefined();
    expect(parseXDate(12)).toBeUndefined();
  });

  it('reads the time inside a post id, but not one from the future', () => {
    expect(snowflakeDate(snow(12, 1), BASE)).toBe(iso(12));
    expect(snowflakeDate(snow(-600, 1), BASE)).toBeUndefined();
    expect(snowflakeDate('nope', BASE)).toBeUndefined();
  });
});

describe('robustness', () => {
  it('never throws on odd input', () => {
    let deep: Record<string, unknown> = { __typename: 'Tweet' };
    for (let i = 0; i < 5000; i++) deep = { next: deep };
    const inputs: unknown[] = [null, undefined, 42, 'text', [], {}, { data: null }, { globalObjects: { tweets: null, users: 7 } }, deep, [[[[[]]]]]];
    for (const input of inputs) {
      expect(() => parseResponse(input)).not.toThrow();
      expect(() => parseCreateTweet(input)).not.toThrow();
      expect(() => parseConversation(input, '1')).not.toThrow();
    }
  });

  it('stops walking a response that is too big', () => {
    const many = Array.from({ length: 300_000 }, (_, i) => ({ n: i }));
    const started = Date.now();
    expect(parseResponse({ data: many }).posts).toEqual([]);
    expect(Date.now() - started).toBeLessThan(5_000);
  });
});
