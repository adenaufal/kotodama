// Sample posts for KOTODAMA_DEMO runs. They follow design/prototype (SCREENS.md
// §6 people, desk.html posts) and are shaped so the local ranker gives the same
// reasons the prototype shows. Times are relative to app start. Nothing here is
// ever fetched: the photo URL is a placeholder that demo mode never loads.

import type { Author, Post, SourceRef, XAccount } from '@shared/types';

export const DEMO_ACCOUNT: XAccount = { id: '1690000000000000001', handle: 'adenaufal', name: 'Ade' };

const START = Date.now();
const ago = (minutes: number) => new Date(START - minutes * 60e3).toISOString();

function person(id: string, handle: string, name: string, extra: Partial<Author> = {}): Author {
  return { id, handle, name, verified: false, ...extra };
}

const RARA = person('1500000000000000001', 'rarabuilds', 'Rara Prameswari', { followers: 8400, following: true, followsYou: true });
const DIMAS = person('1500000000000000002', 'dimasarya_', 'Dimas Arya', { followers: 3100, following: true, followsYou: true });
const NADIA = person('1500000000000000003', 'nadiaputri', 'Nadia Putri', { followers: 52000, following: true, verified: true });
const FAJAR = person('1500000000000000004', 'fajarnug', 'Fajar Nugraha', { followers: 2700 });
const LUKMAN = person('1500000000000000005', 'lukmanhkm', 'Lukman Hakim', { followers: 1200, followsYou: true });
const BIMA = person('1500000000000000006', 'bimawks', 'Bima Wicaksana', { followers: 4100, following: true });
const SEKAR = person('1500000000000000007', 'sekarayu', 'Sekar Ayu', { followers: 9800, following: true });
const ZHAFIR = person('1500000000000000008', 'zhafir_dev', 'Zhafir', { followers: 640, followsYou: true });
const AYU = person('1500000000000000009', 'ayulestari', 'Ayu Lestari', { followers: 15000, following: true });
const ADE = person(DEMO_ACCOUNT.id, DEMO_ACCOUNT.handle, DEMO_ACCOUNT.name);

const FOR_YOU: SourceRef = { kind: 'for-you', columnId: 'for-you' };
const MENTIONS: SourceRef = { kind: 'mentions', columnId: 'mentions' };
const LIST: SourceRef = { kind: 'list', columnId: 'list-indie' };
const OPENED: SourceRef = { kind: 'post' };

interface Seed {
  id: string;
  author: Author;
  text: string;
  lang: string;
  minutesAgo: number;
  metrics: Post['metrics'];
  sources: SourceRef[];
  inReplyTo?: { id: string; handle: string };
  conversationId?: string;
  mentions?: string[];
  media?: Post['media'];
}

function post(seed: Seed): Post {
  return {
    id: seed.id,
    url: `https://x.com/${seed.author.handle}/status/${seed.id}`,
    author: seed.author,
    text: seed.text,
    lang: seed.lang,
    createdAt: ago(seed.minutesAgo),
    metrics: seed.metrics,
    media: seed.media ?? [],
    links: [],
    mentions: seed.mentions ?? [],
    inReplyTo: seed.inReplyTo,
    conversationId: seed.conversationId ?? seed.id,
    capturedAt: ago(Math.max(0, seed.minutesAgo - 1)),
    sources: seed.sources,
  };
}

/** Rara's thread: her opener, then Bima's reply, then the post the prototype opens. */
const RARA_OPENER = post({
  id: '1985099000000000001',
  author: RARA,
  text: 'Spent the weekend running six AI reply tools on my own timeline. Same posts, six sets of drafts, one pattern. Notes below.',
  lang: 'en',
  minutesAgo: 52,
  metrics: { replies: 9, reposts: 6, likes: 140, quotes: 1, views: 6100 },
  sources: [OPENED],
});
const BIMA_IN_THREAD = post({
  id: '1985099000000000002',
  author: BIMA,
  text: 'Curious which one handled threads. Mine kept answering the last post as if the rest never happened.',
  lang: 'en',
  minutesAgo: 31,
  metrics: { replies: 1, reposts: 0, likes: 12, quotes: 0, views: 900 },
  sources: [OPENED],
  inReplyTo: { id: RARA_OPENER.id, handle: RARA.handle },
  conversationId: RARA_OPENER.id,
  mentions: [RARA.handle],
});
/** Ade's own post that Lukman answers. Never queued: it's the viewer's. */
const ADE_POST = post({
  id: '1984990000000000001',
  author: ADE,
  text: 'Kotodama reads the whole thread before it drafts, screenshots included. Then you decide what to say.',
  lang: 'en',
  minutesAgo: 95,
  metrics: { replies: 4, reposts: 2, likes: 37, quotes: 0, views: 2400 },
  sources: [OPENED],
});

export const DEMO_POSTS: Post[] = [
  post({
    id: '1985100000000000101',
    author: RARA,
    text: "AI reply tools keep failing for one boring reason: they read the post, not the conversation. Here's what that looks like in the wild.",
    lang: 'en',
    minutesAgo: 12,
    metrics: { replies: 18, reposts: 42, likes: 310, quotes: 7, views: 12000, bookmarks: 25 },
    sources: [FOR_YOU],
    inReplyTo: { id: BIMA_IN_THREAD.id, handle: BIMA.handle },
    conversationId: RARA_OPENER.id,
    mentions: [BIMA.handle],
    media: [
      {
        kind: 'photo',
        url: 'https://pbs.twimg.com/media/demo-rara-thread.jpg',
        alt: "Screenshot: a detailed seven-post thread, answered with a generic 'Great point, totally agree' reply four seconds later",
        width: 1200,
        height: 675,
      },
    ],
  }),
  post({
    id: '1985100000000000102',
    author: LUKMAN,
    text: 'Bisa baca thread yang campur Indo-Inggris nggak? Timeline gue setengah-setengah.',
    lang: 'in',
    minutesAgo: 8,
    metrics: { replies: 0, reposts: 0, likes: 3, quotes: 0, views: 180 },
    sources: [MENTIONS],
    inReplyTo: { id: ADE_POST.id, handle: DEMO_ACCOUNT.handle },
    conversationId: ADE_POST.id,
    mentions: [DEMO_ACCOUNT.handle],
  }),
  post({
    id: '1985100000000000103',
    author: DIMAS,
    text: 'Lagi bandingin Electron vs Tauri buat app internal. Di Windows RAM-nya ternyata beda tipis.',
    lang: 'in',
    minutesAgo: 25,
    metrics: { replies: 6, reposts: 2, likes: 48, quotes: 0, views: 3300 },
    sources: [FOR_YOU],
  }),
  post({
    id: '1985100000000000104',
    author: NADIA,
    text: "Reply guys aren't the problem. Low-effort replies are. Say one specific thing, or keep scrolling.",
    lang: 'en',
    minutesAgo: 64,
    metrics: { replies: 140, reposts: 96, likes: 1900, quotes: 31, views: 214000, bookmarks: 220 },
    sources: [FOR_YOU],
  }),
  post({
    id: '1985100000000000105',
    author: FAJAR,
    text: '1/ Kenapa produk lokal susah dapet 100 user pertama? Thread pendek, dari tiga kali gagal launch.',
    lang: 'in',
    minutesAgo: 125,
    metrics: { replies: 3, reposts: 11, likes: 86, quotes: 2, views: 7400 },
    sources: [LIST],
  }),
  post({
    id: '1985100000000000106',
    author: SEKAR,
    text: 'Anyone using local AI tools for drafting? Latency still kills it for me past 8B.',
    lang: 'en',
    minutesAgo: 131,
    metrics: { replies: 7, reposts: 1, likes: 29, quotes: 0, views: 2900 },
    sources: [FOR_YOU],
  }),
  post({
    id: '1985100000000000107',
    author: ZHAFIR,
    text: '@adenaufal Kotodama udah bisa dipakai di Windows belum? Pengen coba buat balas thread kerjaan.',
    lang: 'in',
    minutesAgo: 41,
    metrics: { replies: 0, reposts: 0, likes: 2, quotes: 0, views: 95 },
    sources: [MENTIONS],
    mentions: [DEMO_ACCOUNT.handle],
  }),
  post({
    id: '1985100000000000108',
    author: AYU,
    text: 'Design systems are a product, not a project. Somebody has to own the boring parts, or nobody will.',
    lang: 'en',
    minutesAgo: 47,
    metrics: { replies: 12, reposts: 20, likes: 260, quotes: 4, views: 18000 },
    sources: [LIST],
  }),
];

/** The inReplyTo chain above each demo post, oldest first (what TweetDetail would give). */
export const DEMO_ANCESTORS: Record<string, Post[]> = {
  '1985100000000000101': [RARA_OPENER, BIMA_IN_THREAD],
  '1985100000000000102': [ADE_POST],
};
