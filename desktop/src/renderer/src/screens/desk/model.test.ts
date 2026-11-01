import { describe, expect, it } from 'vitest';
import type { Conversation, Post, QueueItem, ReadingNote } from '@shared/types';
import {
  anchorNotes,
  findQuote,
  fixedLine,
  htmlLang,
  inTab,
  lastReadLine,
  nextAfter,
  readingLine,
  remainingLine,
  segments,
  slopList,
  step,
  stillFixed,
  withArticle,
} from './model';

const NOW = Date.parse('2026-10-31T10:00:00Z');

function post(id: string, text: string, over: Partial<Post> = {}): Post {
  return {
    id,
    url: `https://x.com/someone/status/${id}`,
    author: { id: `u-${id}`, handle: `h${id}`, name: `Name ${id}` },
    text,
    createdAt: new Date(NOW - 12 * 60e3).toISOString(),
    metrics: { replies: 18, reposts: 42, likes: 310, quotes: 0 },
    media: [],
    links: [],
    mentions: [],
    capturedAt: new Date(NOW).toISOString(),
    sources: [],
    ...over,
  };
}

const RARA = "AI reply tools keep failing for one boring reason: they read the post, not the conversation. Here's what that looks like in the wild.";

describe('queue', () => {
  const item = (postId: string, score: number, source: QueueItem['source']): QueueItem => ({
    postId,
    score,
    reasons: [],
    summary: '',
    source,
    state: 'new',
    addedAt: new Date(NOW).toISOString(),
  });

  it('puts score 20 and up in Picks and the rest by source', () => {
    expect(inTab(item('a', 20, 'list'), 'picks')).toBe(true);
    expect(inTab(item('a', 19.9, 'for-you'), 'picks')).toBe(false);
    expect(inTab(item('a', 5, 'following'), 'for-you')).toBe(true);
    expect(inTab(item('a', 5, 'mentions'), 'mentions')).toBe(true);
    expect(inTab(item('a', 5, 'search'), 'lists')).toBe(false);
  });

  it('opens the next post down after a skip, then the one above', () => {
    expect(nextAfter('b', ['a', 'b', 'c'], ['a', 'c'])).toBe('c');
    expect(nextAfter('c', ['a', 'b', 'c'], ['a', 'b'])).toBe('b');
    expect(nextAfter('b', ['a', 'b', 'c'], ['a', 'b', 'c'])).toBe('c');
    expect(nextAfter('x', ['a', 'b'], ['a', 'b'])).toBe('a');
    expect(nextAfter('a', ['a'], [])).toBeNull();
  });

  it('moves with J and K, starting from the top', () => {
    expect(step(['a', 'b', 'c'], null, 1)).toBe('a');
    expect(step(['a', 'b', 'c'], null, -1)).toBe('a');
    expect(step(['a', 'b', 'c'], 'b', 1)).toBe('c');
    expect(step(['a', 'b', 'c'], 'c', 1)).toBe('c');
    expect(step(['a', 'b', 'c'], 'a', -1)).toBe('a');
    expect(step([], 'a', 1)).toBeNull();
  });

  it('says when the queue was last read and from where', () => {
    const two = new Date(NOW - 2 * 60e3).toISOString();
    expect(lastReadLine([two, undefined], ['For You', 'Mentions'], NOW)).toBe('Last read 2 minutes ago, from For You and Mentions.');
    expect(lastReadLine([], ['For You'], NOW)).toBe('New picks show up as X loads For You.');
  });
});

describe('text', () => {
  it('maps X language tags to HTML ones', () => {
    expect(htmlLang('in')).toBe('id');
    expect(htmlLang('en')).toBe('en');
    expect(htmlLang('und')).toBeUndefined();
    expect(htmlLang('qme')).toBeUndefined();
    expect(htmlLang(undefined)).toBeUndefined();
  });

  it('finds a quote exactly, or loosely when case, spacing or quote marks differ', () => {
    expect(findQuote(RARA, 'they read the post, not the conversation')).toEqual([51, 91]);
    expect(findQuote(RARA, 'They read  the post,\nnot the conversation')).toEqual([51, 91]);
    expect(findQuote(RARA, 'Here’s what that looks like')).toEqual([93, 120]);
    expect(findQuote('cost (1/7) a [b] $5? yes', '(1/7)  A [b] $5?')).toEqual([5, 20]);
    expect(findQuote(RARA, 'not in the post')).toBeNull();
    expect(findQuote(RARA, 'AI')).toBeNull();
  });

  it('cuts text into plain and marked pieces without losing a character', () => {
    const parts = segments('abcdefghij', [
      { id: 'n2', start: 6, end: 8, delay: 160 },
      { id: 'n1', start: 1, end: 3, delay: 80 },
      { id: 'n3', start: 2, end: 5, delay: 240 },
    ]);
    expect(parts.map((p) => [p.text, p.mark?.id])).toEqual([
      ['a', undefined],
      ['bc', 'n1'],
      ['def', undefined],
      ['gh', 'n2'],
      ['ij', undefined],
    ]);
    expect(segments('<b>hi</b>', []).map((p) => p.text).join('')).toBe('<b>hi</b>');
    expect(segments('', [])).toEqual([{ text: '' }]);
  });
});

describe('anchorNotes', () => {
  const opener = post('1', 'Spent the weekend running six AI reply tools.');
  const bima = post('2', 'Curious which one handled threads.');
  const focal = post('3', RARA, { media: [{ kind: 'photo', url: 'https://pbs.twimg.com/media/a.jpg' }] });
  const conversation: Conversation = { focal, ancestors: [opener, bima], authorThread: [], complete: true };
  const notes: ReadingNote[] = [
    { id: 'n1', anchor: { kind: 'text', postId: '3', quote: 'they read the post, not the conversation' }, title: 'Her point', body: '' },
    { id: 'n2', anchor: { kind: 'image', postId: '3', index: 0 }, title: 'The screenshot', body: '' },
    { id: 'n3', anchor: { kind: 'text', postId: '2', quote: 'handled threads' }, title: 'The ask', body: '' },
    { id: 'n4', anchor: { kind: 'text', postId: '3', quote: 'a sentence nobody wrote' }, title: 'Lost', body: '' },
    { id: 'timing', anchor: { kind: 'stats', postId: '3' }, title: 'Timing', body: '' },
    { id: 'n5', anchor: { kind: 'image', postId: '3', index: 7 }, title: 'Beyond the grid', body: '' },
  ];

  it('marks quotes, rings images and marks the replies count for timing', () => {
    const a = anchorNotes(notes, { conversation, showEarlier: false, showLater: false });
    expect(a.marks.get('3')).toEqual([{ id: 'n1', start: 51, end: 91, delay: 80 }]);
    expect(a.images.has('3:0')).toBe(true);
    expect(a.stats).toEqual({ delay: 240 });
    expect(a.noteAnchor.get('n1')).toBe('note:n1');
    expect(a.noteAnchor.get('n2')).toBe('img:3:0');
    expect(a.noteAnchor.get('timing')).toBe('stats:3');
  });

  it('sends notes about folded posts to the fold, and lost quotes to their post', () => {
    const a = anchorNotes(notes, { conversation, showEarlier: false, showLater: false });
    expect(a.noteAnchor.get('n3')).toBe('earlier');
    expect(a.marks.get('2')).toBeUndefined();
    expect(a.noteAnchor.get('n4')).toBe('post:3');
    expect(a.noteAnchor.get('n5')).toBe('post:3');
  });

  it('marks quotes in earlier posts once they are shown, top to bottom', () => {
    const a = anchorNotes(notes, { conversation, showEarlier: true, showLater: false });
    expect(a.marks.get('2')).toEqual([{ id: 'n3', start: 18, end: 33, delay: 80 }]);
    expect(a.marks.get('3')?.[0].delay).toBe(160);
    expect(a.stats).toEqual({ delay: 320 });
  });

  it('falls back to the focal post for unknown post ids', () => {
    const a = anchorNotes([{ id: 'x', anchor: { kind: 'post', postId: 'nope' }, title: 'T', body: '' }], {
      conversation,
      showEarlier: true,
      showLater: false,
    });
    expect(a.noteAnchor.get('x')).toBe('post:3');
  });

  it('describes what the reading looks at', () => {
    expect(readingLine(conversation)).toBe('Reading the thread and 1 image…');
    expect(readingLine({ ...conversation, ancestors: [], focal: { ...focal, media: [] } })).toBe('Reading the post…');
  });
});

describe('anti-slop lines', () => {
  it('puts the right article in front of a label', () => {
    expect(withArticle('em dash')).toBe('an em dash');
    expect(withArticle('chat opener')).toBe('a chat opener');
    expect(withArticle('"game-changer"')).toBe('"game-changer"');
    expect(withArticle('hashtags')).toBe('hashtags');
    expect(withArticle('emoji')).toBe('emoji');
  });

  it('drops a fixed tell once an edit puts it back', () => {
    const dash = { ruleId: 'dash', label: 'em dash' };
    const gc = { ruleId: 'gc', label: '"game-changer"' };
    expect(stillFixed({ checked: true, rewritten: true, fixed: [dash, gc], remaining: [gc] })).toEqual([dash]);
    expect(stillFixed({ checked: true, rewritten: true, fixed: [dash], remaining: [dash] })).toEqual([]);
  });

  it('lists each label once and stops after a few', () => {
    expect(fixedLine([{ ruleId: 'dash', label: 'em dash' }, { ruleId: 'gc', label: '"game-changer"' }])).toBe('Took out an em dash and "game-changer".');
    expect(remainingLine([{ ruleId: 'a', label: 'chat opener' }, { ruleId: 'b', label: 'Chat opener' }])).toBe('Has a chat opener.');
    const many = ['"delve"', '"crucial"', 'em dash', 'chat opener', '"leverage"', 'hashtags'].map((label, i) => ({ ruleId: String(i), label }));
    expect(slopList(many)).toBe('"delve", "crucial", an em dash and 3 more');
  });
});
