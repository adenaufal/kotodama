// Sample data for KOTODAMA_DEMO runs (QA, screenshots, trying the app without
// an X account or an AI key). Demo runs use their own userData folder, so none
// of this ever mixes with real data.

import { defaultSettings, voiceFromTemplate } from '@shared/defaults';
import type { Post, SentEntry, Voice } from '@shared/types';
import { DEMO_ANCESTORS, DEMO_POSTS } from './demo-data';
import type { Stores } from './store';

export function seedDemo(stores: Stores, mode: 'seeded' | 'fresh'): void {
  const settings = defaultSettings();
  if (mode === 'fresh') {
    stores.settings.set(settings);
    stores.voices.set([]);
    stores.sent.set([]);
    stores.posts.set({ posts: [], queue: [] });
    stores.desk.set({ readings: [], drafts: [] });
    return;
  }

  stores.settings.set({
    ...settings,
    onboarded: true,
    queue: { ...settings.queue, topics: ['AI tools', 'Design systems', 'Indonesian startups', 'reply tools'] },
    columns: [
      { id: 'for-you', kind: 'for-you', title: 'For You', paused: false },
      { id: 'mentions', kind: 'mentions', title: 'Mentions', paused: false },
      { id: 'list-indie', kind: 'list', title: 'Indie builders ID', param: '1580000000000000000', paused: false },
      { id: 'search-reply-tools', kind: 'search', title: 'reply tools', param: 'reply tools', paused: false },
    ],
    usage: { month: new Date().toISOString().slice(0, 7), requests: 412 },
  });

  const now = new Date().toISOString();
  const builder: Voice = {
    ...voiceFromTemplate('builder', 'voice-builder', now),
    description: 'Indie builder in Jakarta. Writes short, dry, specific replies. Shares what worked, not what to buy.',
    examples: [
      'We tried Tauri first. Less RAM, but WebView2 quirks cost us two weeks. Back on Electron, no regrets.',
      'Small thing: 100 user pertama kami datang dari balas thread orang, bukan dari launch. Pelan, tapi yang datang beneran pakai.',
      'What worked for us: answer the one question they asked, then stop. Nobody needs three paragraphs of agreeing.',
    ],
    isDefault: true,
    uses: 142,
  };
  const formal: Voice = { ...voiceFromTemplate('formal', 'voice-formal', now), uses: 18 };
  const santai: Voice = {
    ...voiceFromTemplate('friendly', 'voice-santai', now),
    name: 'Santai ID',
    description: 'Ngobrol santai pakai bahasa sehari-hari. Pendek, jujur, sesekali bercanda.',
    language: 'id',
    tone: { formality: 15, humor: 60, technical: 35, empathy: 70, energy: 55, authenticity: 85 },
    leanOn: ['jujur aja', 'pengalaman gue'],
    neverSay: ['Anda', 'emoji'],
    uses: 31,
  };
  stores.voices.set([builder, formal, santai]);

  // Posts arrive the way they would from columns; the queue is ranked on start.
  stores.posts.set({ posts: [...DEMO_POSTS, ...Object.values(DEMO_ANCESTORS).flat()], queue: [] });
  stores.desk.set({ readings: [], drafts: [] });

  const minutesAgo = (m: number) => new Date(Date.now() - m * 60e3).toISOString();
  // A past reply's post: a demo post moved back in time so it predates the reply.
  const pastPost = (i: number, minutes: number): Post => {
    const post = DEMO_POSTS[i % DEMO_POSTS.length];
    return { ...post, id: `${post.id}-sent`, createdAt: minutesAgo(minutes), capturedAt: minutesAgo(minutes - 1) };
  };
  const sent: SentEntry[] = [
    {
      id: 'demo-sent-1',
      target: pastPost(2, 215),
      ancestors: [],
      reply: 'We tried Tauri first. Less RAM, but WebView2 quirks cost us two weeks. Back on Electron, no regrets.',
      replyId: '1985000000000000001',
      replyUrl: 'https://x.com/adenaufal/status/1985000000000000001',
      status: 'posted',
      voiceId: builder.id,
      voiceName: builder.name,
      openedAt: minutesAgo(190),
      insertedAt: minutesAgo(188),
      postedAt: minutesAgo(187),
      engagement: { likes: 12, replies: 2, reposts: 1, seenAt: minutesAgo(30) },
    },
    {
      id: 'demo-sent-2',
      target: pastPost(4, 26 * 60 + 40),
      ancestors: [],
      reply: 'Small thing: 100 user pertama kami datang dari balas thread orang, bukan dari launch. Pelan, tapi yang datang beneran pakai.',
      status: 'inserted',
      voiceId: builder.id,
      voiceName: builder.name,
      openedAt: minutesAgo(26 * 60),
      insertedAt: minutesAgo(26 * 60 - 3),
    },
    {
      id: 'demo-sent-3',
      target: pastPost(3, 3 * 24 * 60 + 90),
      ancestors: [],
      reply: 'What worked for us: answer the one question they asked, then stop. Nobody needs three paragraphs of agreeing.',
      status: 'drafted',
      voiceId: builder.id,
      voiceName: builder.name,
      openedAt: minutesAgo(3 * 24 * 60),
    },
  ];
  stores.sent.set(sent);
}
