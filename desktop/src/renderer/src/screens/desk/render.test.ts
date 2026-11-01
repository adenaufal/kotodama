// Renders the Desk's conversation sheet and Insert sheet to static markup for
// states demo mode can't reach on its own: the anti-slop notes, a rejected key,
// an ended session, a failed insert. No DOM needed (effects don't run here).

import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it } from 'vitest';
import { defaultSettings } from '@shared/defaults';
import type { AppState } from '@/lib/store';
import { useApp } from '@/lib/store';
import type { Conversation, Draft, DraftSet, Post, Reading } from '@shared/types';
import { ConversationSheet } from './Conversation';
import { InsertSheet } from './InsertSheet';

const NOW = Date.now();
const RARA = "AI reply tools keep failing for one boring reason: they read the post, not the conversation. Here's what that looks like in the wild.";

function post(id: string, text: string, over: Partial<Post> = {}): Post {
  return {
    id,
    url: `https://x.com/rarabuilds/status/${id}`,
    author: { id: `u${id}`, handle: 'rarabuilds', name: 'Rara Prameswari' },
    text,
    lang: 'en',
    createdAt: new Date(NOW - 12 * 60e3).toISOString(),
    metrics: { replies: 18, reposts: 42, likes: 310, quotes: 0, views: 12000 },
    media: [],
    links: [],
    mentions: [],
    capturedAt: new Date(NOW).toISOString(),
    sources: [{ kind: 'for-you', columnId: 'for-you' }],
    ...over,
  };
}

const focal = post('3', RARA, { media: [{ kind: 'photo', url: 'https://pbs.twimg.com/media/demo.jpg', alt: 'Screenshot: a seven-post thread' }] });
const convo: Conversation = { focal, ancestors: [post('1', 'Spent the weekend on six reply tools.'), post('2', 'Which one handled threads?')], authorThread: [], complete: true };

const done: Reading = {
  postId: '3',
  status: 'done',
  notes: [
    { id: 'n1', anchor: { kind: 'text', postId: '3', quote: 'they read the post, not the conversation' }, title: "Rara's point", body: 'Tools answer the last post.' },
    { id: 'n2', anchor: { kind: 'image', postId: '3', index: 0 }, title: 'The screenshot', body: 'A "great point!!" reply.' },
    { id: 'timing', anchor: { kind: 'stats', postId: '3' }, title: 'Timing', body: '18 replies in 12 minutes.' },
  ],
  imagesRead: 1,
  imageStatus: 'read',
  at: new Date(NOW).toISOString(),
};

function draftSet(drafts: Draft[], over: Partial<DraftSet> = {}): DraftSet {
  return {
    postId: '3',
    requestId: 'r1',
    status: 'done',
    drafts,
    index: 0,
    request: { postId: '3', intent: '', tone: 'casual', length: 'medium', voiceId: '' },
    at: new Date(NOW).toISOString(),
    ...over,
  };
}

const clean = { checked: true, rewritten: false, fixed: [], remaining: [] };

/**
 * zustand hands useSyncExternalStore getInitialState as the server snapshot,
 * so a static render reads the initial state object: the fixture goes there
 * as well as into the live state.
 */
function given(over: Partial<AppState>): void {
  const state: Partial<AppState> = {
    ready: true,
    demo: true,
    settings: defaultSettings(),
    session: { status: 'signed-in', account: { id: 'me', handle: 'adenaufal', name: 'Ade' } },
    keys: {
      claude: { provider: 'claude', configured: true, ok: true },
      openai: { provider: 'openai', configured: false },
      gemini: { provider: 'gemini', configured: false },
    },
    queue: [],
    posts: { '3': focal },
    conversations: { '3': convo },
    readings: { '3': done },
    drafts: {},
    asks: {},
    voices: [],
    openPostId: '3',
    overlay: null,
    insert: null,
    ...over,
  };
  useApp.setState(state);
  Object.assign(useApp.getInitialState(), state);
}

const page = () => renderToStaticMarkup(h(ConversationSheet, { postId: '3', queueEmpty: false, onSkip: () => undefined }));
const insertSheet = () => renderToStaticMarkup(h(InsertSheet));

/** The visible words, entities decoded. */
function words(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ');
}

beforeEach(() => given({}));

describe('the reading', () => {
  it('marks the quote, rings the image and marks the replies count, each tied to its note', () => {
    const html = page();
    expect(html).toContain('<span class="mk" data-anchor="note:n1" style="--d:80ms">they read the post, not the conversation</span>');
    expect(html).toContain('class="m off flag" data-anchor="img:3:0"');
    expect(html).toContain('<span class="mk" style="--d:240ms"><b>18</b> replies</span>');
    expect(html).toContain('data-for="note:n1"');
    expect(html).toContain('data-for="img:3:0"');
    expect(html).toContain('data-for="stats:3"');
    expect(words(html)).toContain('2 earlier posts in this thread');
  });

  it('renders X text as text, never as markup', () => {
    given({ conversations: { '3': { ...convo, focal: { ...focal, text: '<img src=x onerror=alert(1)> hi' } } } });
    const html = page();
    expect(html).not.toContain('<img src=x');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt; hi');
  });

  it('shows the reading in progress, a failed reading and a failed image', () => {
    given({ readings: {} });
    expect(words(page())).toContain('Reading the thread and 1 image…');
    given({ readings: { '3': { ...done, status: 'failed', error: 'Claude took too long.', notes: [done.notes[2]] } } });
    expect(words(page())).toContain("Couldn't read the thread Claude took too long. Try again");
    given({ readings: { '3': { ...done, imageStatus: 'failed', notes: [done.notes[0]] } } });
    const html = page();
    expect(words(html)).toContain("Couldn't read the image Drafts use the post text only. Try again");
    expect(html).toContain('data-for="media:3"');
    expect(html).not.toContain('m off flag');
  });
});

describe('the reply', () => {
  it('shows the draft, its note, the flip and the count', () => {
    given({ drafts: { '3': draftSet([{ id: 'd1', text: 'Agreed. Wrong reading, wrong reply.', note: 'No pitch.', slop: clean }, { id: 'd2', text: 'Two', slop: clean }]) } });
    const html = page();
    const text = words(html);
    expect(html).toContain('<textarea class="dtext" aria-label="Draft 1 of 2"');
    expect(text).toContain('Draft 1 of 2');
    expect(text).toContain('Your draft No pitch.');
    expect(text).toContain('35 / 280');
    expect(html).toContain('aria-label="Previous draft" disabled=""');
  });

  it('flags a draft over 280 characters', () => {
    given({ drafts: { '3': draftSet([{ id: 'd1', text: 'x'.repeat(300), slop: clean }]) } });
    const html = page();
    expect(html).toContain('<span class="n over">300 / 280');
  });

  it('shows the skeleton while drafting, and a failed draft with Try again', () => {
    given({ drafts: { '3': draftSet([], { status: 'drafting' }) } });
    let text = words(page());
    expect(text).toContain('Writing 3 drafts…');
    expect(text).toContain('Insert into X Stop');
    expect(text).toContain('Drafting…');
    given({ drafts: { '3': draftSet([], { status: 'failed', error: 'Gemini is busy. Try again in a minute.', errorKind: 'quota' }) } });
    text = words(page());
    expect(text).toContain("Couldn't draft replies. Gemini is busy. Try again in a minute. Try again");
  });
});

describe('the anti-slop check', () => {
  const checked: Draft = {
    id: 'd2',
    text: 'Same thing we saw. Once the tool read the whole thread, the replies stopped sounding like they skipped it.',
    slop: {
      checked: true,
      rewritten: true,
      fixed: [
        { ruleId: 'en.punct.emdash', label: 'em dash' },
        { ruleId: 'en.vocab.game-changer', label: '"game-changer"' },
      ],
      remaining: [{ ruleId: 'en.opener', label: 'chat opener' }],
      original: 'Great point! This is a game-changer — once a tool reads the whole thread…',
    },
  };

  it('says what it took out and what is still there, with Show original and Rewrite', () => {
    given({ drafts: { '3': draftSet([checked]) } });
    const html = page();
    const text = words(html);
    expect(text).toContain('Plain words Took out an em dash and "game-changer". Show original');
    expect(text).toContain('Still sounds generic Has a chat opener. Rewrite');
    expect(html).toContain('aria-expanded="false"');
    // The original stays folded until asked for.
    expect(text).not.toContain('Great point! This is a game-changer');
  });

  it('stops saying "Took out" once the user typed the same tells back in', () => {
    given({ drafts: { '3': draftSet([{ ...checked, slop: { ...checked.slop, remaining: checked.slop.fixed } }]) } });
    const text = words(page());
    expect(text).not.toContain('Plain words');
    expect(text).toContain('Still sounds generic Has an em dash and "game-changer". Rewrite');
  });

  it('shows nothing when the check is off', () => {
    const settings = defaultSettings();
    given({ settings: { ...settings, ai: { ...settings.ai, antiSlop: 'off' } }, drafts: { '3': draftSet([checked]) } });
    const text = words(page());
    expect(text).not.toContain('Plain words');
    expect(text).not.toContain('Still sounds generic');
  });
});

describe('problems', () => {
  it('pauses drafting when the key was rejected and offers sign-in when the session ended', () => {
    given({
      session: { status: 'expired' },
      keys: { ...useApp.getState().keys, claude: { provider: 'claude', configured: true, ok: false, error: 'bad key' } },
    });
    const html = page();
    const text = words(html);
    expect(text).toContain("Your x.com session ended. Kotodama can't read new posts until you sign in again. Sign in to X");
    expect(text).toContain("Claude didn't accept your API key. Drafting is paused. Your drafts so far are safe. Open AI settings");
    expect(html).toContain('disabled="" title="Paused until your AI key works"');
  });

  it('points to AI settings when there is no key yet', () => {
    given({ keys: { ...useApp.getState().keys, claude: { provider: 'claude', configured: false } } });
    const html = page();
    expect(words(html)).toContain('No Claude API key yet. Add one to read posts and draft replies. Open AI settings');
    expect(html).toContain('title="Add an AI key in Settings first"');
  });
});

describe('the Insert sheet', () => {
  it('frames X’s reply box while it opens', () => {
    given({ overlay: { id: 'insert' }, insert: { postId: '3', state: 'loading' }, drafts: { '3': draftSet([{ id: 'd1', text: 'Agreed.', slop: clean }]) } });
    const html = insertSheet();
    expect(html).toContain('class="xslot xframe"');
    expect(words(html)).toContain("Opening X's reply box…");
    expect(words(html)).toContain("Kotodama pastes your draft. It won't press Reply for you.");
  });

  it('offers Copy reply and Open on X when the box did not open', () => {
    given({
      overlay: { id: 'insert' },
      insert: { postId: '3', state: 'failed', error: 'Sign in to X first.' },
      drafts: { '3': draftSet([{ id: 'd1', text: 'Agreed. Wrong reading, wrong reply.', slop: clean }]) },
    });
    const html = insertSheet();
    const text = words(html);
    expect(text).toContain("X's reply box didn't open. Sign in to X first. Copy reply Open on X");
    expect(text).toContain('Agreed. Wrong reading, wrong reply.');
    expect(text).toContain('Nothing was posted.');
    expect(html).not.toContain('xslot');
  });
});
