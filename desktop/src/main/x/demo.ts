// Demo mode (KOTODAMA_DEMO=1) for the X module: what the local look-alike
// pages in resources/demo show, the thread an opened post "loads", and the
// reply the demo composer "posts". Pure and offline: nothing here touches
// the network, and the pages it feeds load nothing either.

import type { Author, Column, Conversation, Post, SourceRef } from '@shared/types';
import { DEMO_ACCOUNT, DEMO_ANCESTORS, DEMO_POSTS } from '../demo-data';
import { cleanText } from './sanitize';

/** One post as the demo column page draws it. Display only: never parsed back. */
export interface DemoCard {
  id: string;
  handle: string;
  name: string;
  verified: boolean;
  /** Avatar color, 1-7 as in the prototype, or 0 for the signed-in user (ink). */
  tone: number;
  text: string;
  lang?: string;
  /** ISO time. */
  at: string;
  replyTo?: string;
  repostedBy?: string;
  metrics: { replies: number; reposts: number; likes: number; views?: number };
  photo?: { alt?: string; width?: number; height?: number };
}

export interface DemoPage {
  kind: Column['kind'];
  title: string;
  /** Search query or @handle. */
  param?: string;
  cards: DemoCard[];
}

/** Avatar colors from SCREENS.md §6. */
const TONES: Record<string, number> = {
  rarabuilds: 1,
  dimasarya_: 2,
  nadiaputri: 3,
  fajarnug: 4,
  lukmanhkm: 5,
  bimawks: 6,
  sekarayu: 7,
  zhafir_dev: 6,
  ayulestari: 3,
};

/** Everyone in the demo data, by handle. */
function people(): Map<string, Author> {
  const map = new Map<string, Author>();
  for (const p of [...DEMO_POSTS, ...Object.values(DEMO_ANCESTORS).flat()]) map.set(p.author.handle, p.author);
  return map;
}

/**
 * Posts the demo columns show around the queue's posts, so a column reads
 * like a timeline. From design/prototype/deck.html. Not in DEMO_POSTS, so
 * they are never picked and never reach the queue.
 */
const EXTRAS: Record<Column['kind'], { handle: string; text: string; lang: string; minutesAgo: number; replyTo?: string; metrics: DemoCard['metrics'] }[]> = {
  'for-you': [
    { handle: 'bimawks', lang: 'in', minutesAgo: 14, text: 'Small thing that fixed our support inbox: jawab pertanyaannya dulu, baru jelasin konteks. Waktu balas turun dari 9 jam ke 4.', metrics: { replies: 3, reposts: 1, likes: 27, views: 1900 } },
    { handle: 'ayulestari', lang: 'en', minutesAgo: 41, text: 'Design system tip that saved us a week: name tokens for what they do, not how they look. "danger", not "red-600".', metrics: { replies: 6, reposts: 22, likes: 148, views: 7400 } },
    { handle: 'lukmanhkm', lang: 'in', minutesAgo: 118, text: 'Akhirnya pindah dari Notion ke file markdown biasa. Search lebih cepat, sync lewat git. Kangen database view sih.', metrics: { replies: 12, reposts: 3, likes: 88, views: 4100 } },
  ],
  following: [
    { handle: 'rarabuilds', lang: 'in', minutesAgo: 9, text: 'Kalau onboarding kamu butuh 9 langkah, masalahnya bukan di onboarding.', metrics: { replies: 15, reposts: 30, likes: 205, views: 11000 } },
    { handle: 'bimawks', lang: 'in', minutesAgo: 14, text: 'Small thing that fixed our support inbox: jawab pertanyaannya dulu, baru jelasin konteks. Waktu balas turun dari 9 jam ke 4.', metrics: { replies: 3, reposts: 1, likes: 27, views: 1900 } },
    { handle: 'ayulestari', lang: 'en', minutesAgo: 41, text: 'Design system tip that saved us a week: name tokens for what they do, not how they look. "danger", not "red-600".', metrics: { replies: 6, reposts: 22, likes: 148, views: 7400 } },
    { handle: 'dimasarya_', lang: 'in', minutesAgo: 170, text: 'MRR update: Rp 18,4 juta. Naik pelan, churn turun ke 2,1%. Boring growth is still growth.', metrics: { replies: 21, reposts: 6, likes: 240, views: 9800 } },
  ],
  mentions: [
    { handle: 'ayulestari', lang: 'in', minutesAgo: 66, replyTo: DEMO_ACCOUNT.handle, text: 'Makasih thread onboarding-nya. Kami potong jadi 3 langkah, signup naik 12% minggu ini.', metrics: { replies: 1, reposts: 0, likes: 14, views: 620 } },
    { handle: 'fajarnug', lang: 'in', minutesAgo: 128, text: 'Indie builder Indonesia yang rajin nulis soal proses, bukan cuma hasil: @rarabuilds @adenaufal @sekarayu. Tambahin dong.', metrics: { replies: 12, reposts: 8, likes: 96, views: 5100 } },
    { handle: 'sekarayu', lang: 'en', minutesAgo: 300, replyTo: DEMO_ACCOUNT.handle, text: 'Your thread on writing in your own voice finally got me to write mine down. Tiga paragraf, cukup.', metrics: { replies: 0, reposts: 0, likes: 9, views: 480 } },
  ],
  list: [
    { handle: 'zhafir_dev', lang: 'in', minutesAgo: 40, text: 'Shipped dark mode buat dashboard klien. 3 minggu, 214 token warna, nol regresi visual. Thread soal caranya besok.', metrics: { replies: 7, reposts: 5, likes: 88, views: 4600 } },
    { handle: 'dimasarya_', lang: 'in', minutesAgo: 170, text: 'MRR update: Rp 18,4 juta. Naik pelan, churn turun ke 2,1%. Boring growth is still growth.', metrics: { replies: 21, reposts: 6, likes: 240, views: 9800 } },
    { handle: 'bimawks', lang: 'en', minutesAgo: 360, text: 'Hiring: 1 frontend engineer, remote dari mana aja di Indonesia. React, taste, and patience for legacy CSS.', metrics: { replies: 8, reposts: 19, likes: 74, views: 6200 } },
  ],
  search: [
    { handle: 'ayulestari', lang: 'in', minutesAgo: 6, text: 'Nyobain tiga reply tools minggu ini. Semuanya jago nulis, nggak ada yang baca konteks.', metrics: { replies: 0, reposts: 0, likes: 4, views: 96 } },
    { handle: 'bimawks', lang: 'en', minutesAgo: 22, text: 'Hot take: reply tools that post for you are a ban waiting to happen. Draft, sure. Post, never.', metrics: { replies: 11, reposts: 6, likes: 83, views: 3900 } },
    { handle: 'zhafir_dev', lang: 'in', minutesAgo: 35, text: 'Bikin reply tools sendiri pakai Claude Haiku. Ternyata biaya baca gambar lebih mahal dari nulis balasannya.', metrics: { replies: 3, reposts: 2, likes: 19, views: 1100 } },
    { handle: 'fajarnug', lang: 'in', minutesAgo: 62, text: 'Reply tools paling berguna buat gue: yang bilang "jangan balas yang ini".', metrics: { replies: 2, reposts: 3, likes: 41, views: 2200 } },
    { handle: 'lukmanhkm', lang: 'in', minutesAgo: 190, text: 'Ada reply tools yang ngerti Bahasa Indonesia? Butuh buat tim CS, bukan buat X.', metrics: { replies: 9, reposts: 0, likes: 12, views: 1800 } },
    { handle: 'nadiaputri', lang: 'en', minutesAgo: 245, text: 'Most reply tools optimise for speed. The replies people remember were slow, specific and a little risky.', metrics: { replies: 18, reposts: 27, likes: 302, views: 15000 } },
  ],
  profile: [],
};

/**
 * The signed-in user's own recent posts, for a demo profile column ("Learn
 * from my posts"). They follow Ade's post in DEMO_ANCESTORS.
 */
const OWN_POSTS: { text: string; lang: string; minutesAgo: number; metrics: Post['metrics'] }[] = [
  { lang: 'in', minutesAgo: 260, text: 'Small thing: balasan yang paling sering dibales balik itu yang nanya satu hal spesifik. Bukan yang setuju doang.', metrics: { replies: 6, reposts: 3, likes: 52, quotes: 1, views: 3100 } },
  { lang: 'en', minutesAgo: 1380, text: 'What worked for us: read the whole thread before replying. The last post is usually the least useful part of it.', metrics: { replies: 9, reposts: 11, likes: 140, quotes: 2, views: 8800 } },
  { lang: 'in', minutesAgo: 1700, text: 'Electron atau Tauri? Kami tetap di Electron. WebView2 sempat bikin pusing dua minggu, nggak worth buat app sekecil ini.', metrics: { replies: 14, reposts: 2, likes: 61, quotes: 0, views: 4200 } },
  { lang: 'en', minutesAgo: 2900, text: 'Reply-only on purpose. Kotodama drafts, you press Post. That line is not moving.', metrics: { replies: 3, reposts: 5, likes: 77, quotes: 1, views: 3900 } },
  { lang: 'in', minutesAgo: 4300, text: 'Lagi ngetes anti-slop check buat Bahasa Indonesia. Kata yang paling sering kena ternyata "sangat".', metrics: { replies: 7, reposts: 1, likes: 45, quotes: 0, views: 2600 } },
];

const OWN_BASE_ID = 1984900000000000000n;
const EXTRA_BASE_ID = 1985200000000000000n;

function sameHandle(a: string | undefined, b: string | undefined): boolean {
  return !!a && !!b && a.toLowerCase() === b.replace(/^@/, '').toLowerCase();
}

/** The signed-in demo user's own posts, newest first, as a profile column would capture them. */
export function demoOwnPosts(now: number, source?: SourceRef): Post[] {
  const author: Author = { id: DEMO_ACCOUNT.id, handle: DEMO_ACCOUNT.handle, name: DEMO_ACCOUNT.name, verified: false };
  const known = Object.values(DEMO_ANCESTORS)
    .flat()
    .filter((p) => p.author.id === DEMO_ACCOUNT.id)
    .map((p): Post => ({ ...p, sources: source ? [source] : [] }));
  const more = OWN_POSTS.map((p, i): Post => {
    const id = String(OWN_BASE_ID + BigInt(i + 1));
    return {
      id,
      url: `https://x.com/${author.handle}/status/${id}`,
      author,
      text: p.text,
      lang: p.lang,
      createdAt: new Date(now - p.minutesAgo * 60e3).toISOString(),
      metrics: p.metrics,
      media: [],
      links: [],
      mentions: [],
      conversationId: id,
      capturedAt: new Date(now).toISOString(),
      sources: source ? [source] : [],
    };
  });
  return [...known, ...more].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

/**
 * What a demo column "captures" when it loads. Only the demo user's own
 * profile does: those posts feed "Learn from my posts", and the queue skips
 * the user's own posts. Other columns show the seeded posts and add nothing,
 * so the demo queue stays exactly as seeded.
 */
export function demoCapture(column: Pick<Column, 'id' | 'kind' | 'param'>, now: number): Post[] {
  if (column.kind !== 'profile' || !sameHandle(DEMO_ACCOUNT.handle, column.param)) return [];
  return demoOwnPosts(now, { kind: 'profile', columnId: column.id });
}

function cardFromPost(p: Post): DemoCard {
  const photo = p.media.find((m) => m.kind === 'photo');
  return {
    id: p.id,
    handle: p.author.handle,
    name: p.author.name,
    verified: p.author.verified === true,
    tone: p.author.id === DEMO_ACCOUNT.id ? 0 : (TONES[p.author.handle] ?? 6),
    text: p.text,
    lang: p.lang,
    at: p.createdAt,
    replyTo: p.inReplyTo?.handle,
    repostedBy: p.repostedBy?.name,
    metrics: { replies: p.metrics.replies, reposts: p.metrics.reposts, likes: p.metrics.likes, views: p.metrics.views },
    photo: photo ? { alt: photo.alt, width: photo.width, height: photo.height } : undefined,
  };
}

/**
 * What a demo column shows: the DEMO_POSTS that came from this kind of
 * column (the queue's posts, so the preload marks them as picked), plus a
 * few ordinary posts around them, newest first.
 */
export function demoColumnPage(column: Pick<Column, 'kind' | 'title' | 'param'>, now: number): DemoPage {
  const who = people();
  let cards: DemoCard[];
  if (column.kind === 'profile') {
    cards = sameHandle(DEMO_ACCOUNT.handle, column.param)
      ? demoOwnPosts(now).map(cardFromPost)
      : DEMO_POSTS.filter((p) => sameHandle(p.author.handle, column.param)).map(cardFromPost);
  } else {
    const queued = DEMO_POSTS.filter((p) => p.sources.some((s) => s.kind === column.kind)).map(cardFromPost);
    const extras = EXTRAS[column.kind].flatMap((e, i): DemoCard[] => {
      const author = who.get(e.handle);
      if (!author) return [];
      return [
        {
          id: String(EXTRA_BASE_ID + BigInt(Object.keys(EXTRAS).indexOf(column.kind) * 100 + i + 1)),
          handle: author.handle,
          name: author.name,
          verified: author.verified === true,
          tone: TONES[author.handle] ?? 6,
          text: e.text,
          lang: e.lang,
          at: new Date(now - e.minutesAgo * 60e3).toISOString(),
          replyTo: e.replyTo,
          metrics: e.metrics,
        },
      ];
    });
    cards = [...queued, ...extras];
  }
  cards.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  return { kind: column.kind, title: column.title, param: column.param, cards };
}

/** The page payload, as the URL fragment column.html reads ("#d=<json>"). */
export function encodeDemoPage(page: DemoPage): string {
  return `d=${encodeURIComponent(JSON.stringify(page))}`;
}

/** The thread an opened demo post "loads": the same posts DEMO_ANCESTORS lists, complete. */
export function demoConversation(postId: string): Conversation | null {
  const focal = DEMO_POSTS.find((p) => p.id === postId) ?? Object.values(DEMO_ANCESTORS).flat().find((p) => p.id === postId);
  if (!focal) return null;
  return { focal, ancestors: DEMO_ANCESTORS[postId] ?? [], authorThread: [], complete: true };
}

/** A post id in X's snowflake format for `ms`. */
export function demoSnowflake(ms: number, sequence = 0): string {
  return (((BigInt(Math.floor(ms)) - 1288834974657n) << 22n) | BigInt(sequence & 0xfff)).toString();
}

/** The reply the demo composer "posted" (the user pressed its Reply button). */
export function demoReply(target: Pick<Post, 'id' | 'author' | 'conversationId'>, text: string, now: number): Post {
  const id = demoSnowflake(now);
  const at = new Date(now).toISOString();
  return {
    id,
    url: `https://x.com/${DEMO_ACCOUNT.handle}/status/${id}`,
    author: { id: DEMO_ACCOUNT.id, handle: DEMO_ACCOUNT.handle, name: DEMO_ACCOUNT.name, verified: false },
    text: cleanText(text),
    createdAt: at,
    metrics: { replies: 0, reposts: 0, likes: 0, quotes: 0 },
    media: [],
    links: [],
    mentions: [],
    inReplyTo: { id: target.id, handle: target.author.handle },
    conversationId: target.conversationId ?? target.id,
    capturedAt: at,
    sources: [],
  };
}

/** The query compose.html reads: the post being answered and the draft. */
export function demoComposeQuery(post: Pick<Post, 'id' | 'author' | 'text' | 'createdAt'>, text: string): Record<string, string> {
  return {
    in_reply_to: post.id,
    text,
    name: post.author.name,
    handle: post.author.handle,
    tone: String(TONES[post.author.handle] ?? 6),
    post: post.text.slice(0, 600),
    at: post.createdAt,
  };
}
