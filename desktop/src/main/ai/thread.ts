// The conversation as a model sees it: sanitized, capped, with short refs (p1,
// p2, ...) instead of 19-digit ids, rendered inside one <x_thread> data block.
// Also picks which images the reading looks at.

import { agoLong } from '@shared/format';
import type { Conversation, Media, Post, XAccount } from '@shared/types';
import { PROMPT_LIMITS, attr, cleanHandle, cleanPromptLine, cleanPromptText } from './sanitize';

/** earlier: the thread above, oldest first. focal: the post being answered. quoted: quoted by the focal post. follow-up: the author's own posts right under it. */
export type PostRole = 'earlier' | 'focal' | 'quoted' | 'follow-up';

export interface ThreadMedia {
  kind: Media['kind'];
  alt?: string;
}

export interface ThreadPost {
  /** Short ref used in prompts and in the model's answers: 'p1', 'p2', ... */
  ref: string;
  id: string;
  role: PostRole;
  handle: string;
  name: string;
  /** Sanitized and capped: exactly what the model reads. */
  text: string;
  createdAt?: string;
  /** X's language code ('en', 'in', 'und'), when it sent one. */
  lang?: string;
  replyingTo?: string;
  /** Written by the signed-in user. */
  mine: boolean;
  media: ThreadMedia[];
  links: string[];
  card?: string;
}

export interface ThreadView {
  /** Document order: earlier posts, the focal post, its quoted post, follow-ups. */
  posts: ThreadPost[];
  focal: ThreadPost;
  viewer?: { handle: string; name: string };
  /** False when X's post page never loaded, so earlier posts may be missing. */
  complete: boolean;
}

/** An image the reading may attach. */
export interface ImageCandidate {
  ref: string;
  postId: string;
  /** Index into that post's media. */
  index: number;
  kind: Media['kind'];
  /** The small variant on pbs.twimg.com. */
  url: string;
  alt?: string;
}

/** An image that loaded and goes to the model as "image n". */
export interface ImageSlot extends ImageCandidate {
  n: number;
}

export const MAX_IMAGES = 4;

const isoOrUndefined = (s: string | undefined) => (s && !Number.isNaN(Date.parse(s)) ? s : undefined);

export function viewThread(conversation: Conversation, viewer?: XAccount): ThreadView {
  const me = viewer ? cleanHandle(viewer.handle).toLowerCase() : '';
  const seen = new Set<string>();
  let n = 0;

  const make = (post: Post, role: PostRole, max: number): ThreadPost => {
    seen.add(post.id);
    const handle = cleanHandle(post.author.handle) || 'unknown';
    const card = post.card?.title ? cleanPromptLine(post.card.title, PROMPT_LIMITS.link) : '';
    const domain = post.card?.domain ? cleanPromptLine(post.card.domain, 60) : '';
    return {
      ref: `p${++n}`,
      id: post.id,
      role,
      handle,
      name: cleanPromptLine(post.author.name, PROMPT_LIMITS.name) || handle,
      text: cleanPromptText(post.text, max),
      createdAt: isoOrUndefined(post.createdAt),
      lang: post.lang && /^[a-z]{2,3}(?:-[a-z0-9]{2,8})?$/i.test(post.lang) ? post.lang.toLowerCase() : undefined,
      replyingTo: cleanHandle(post.inReplyTo?.handle) || undefined,
      mine: !!viewer && ((!!me && handle.toLowerCase() === me) || post.author.id === viewer.id),
      media: post.media.slice(0, MAX_IMAGES).map((m) => ({ kind: m.kind, alt: cleanPromptLine(m.alt, PROMPT_LIMITS.alt) || undefined })),
      links: post.links.slice(0, 3).map((l) => cleanPromptLine(l.display || l.url, PROMPT_LIMITS.link)).filter(Boolean),
      card: card ? (domain ? `${card} (${domain})` : card) : undefined,
    };
  };

  const ancestors = conversation.ancestors
    .filter((p, i, all) => p.id !== conversation.focal.id && all.findIndex((x) => x.id === p.id) === i)
    .slice(-PROMPT_LIMITS.ancestors)
    .map((p) => make(p, 'earlier', PROMPT_LIMITS.ancestor));
  const focal = make(conversation.focal, 'focal', PROMPT_LIMITS.focal);
  const quoted = conversation.focal.quoted && !seen.has(conversation.focal.quoted.id) ? [make(conversation.focal.quoted, 'quoted', PROMPT_LIMITS.quoted)] : [];
  const followUps = conversation.authorThread
    .filter((p) => !seen.has(p.id))
    .slice(0, PROMPT_LIMITS.authorThread)
    .map((p) => make(p, 'follow-up', PROMPT_LIMITS.authorPost));

  return {
    posts: [...ancestors, focal, ...quoted, ...followUps],
    focal,
    viewer: viewer ? { handle: cleanHandle(viewer.handle), name: cleanPromptLine(viewer.name, PROMPT_LIMITS.name) } : undefined,
    complete: conversation.complete,
  };
}

/**
 * The small variant of an X image, or null for anything that isn't
 * https://pbs.twimg.com. X's page never decides what Kotodama fetches.
 */
export function smallImageUrl(raw: string | undefined): string | null {
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.hostname !== 'pbs.twimg.com' || url.port || url.username || url.password) return null;
  if (url.pathname.startsWith('/media/')) url.pathname = url.pathname.replace(/\.(?:jpe?g|png|webp|gif)$/i, '');
  url.search = '';
  url.hash = '';
  url.searchParams.set('format', 'jpg');
  url.searchParams.set('name', 'small');
  return url.toString();
}

/** Up to 4 images: the focal post first, then the quoted post, then earlier posts (nearest first), then follow-ups. */
export function imageCandidates(conversation: Conversation, view: ThreadView): ImageCandidate[] {
  const byId = new Map(view.posts.map((p) => [p.id, p]));
  const order: Post[] = [
    conversation.focal,
    ...(conversation.focal.quoted ? [conversation.focal.quoted] : []),
    ...[...conversation.ancestors].reverse(),
    ...conversation.authorThread,
  ];
  const out: ImageCandidate[] = [];
  const done = new Set<string>();
  for (const post of order) {
    const tp = byId.get(post.id);
    if (!tp || done.has(post.id)) continue;
    done.add(post.id);
    for (const [index, m] of post.media.slice(0, MAX_IMAGES).entries()) {
      if (out.length >= MAX_IMAGES) return out;
      const url = smallImageUrl(m.url);
      if (url) out.push({ ref: tp.ref, postId: post.id, index, kind: m.kind, url, alt: tp.media[index]?.alt });
    }
  }
  return out;
}

const KIND_WORD: Record<Media['kind'], string> = { photo: 'photo', video: 'video (poster frame)', gif: 'GIF (first frame)' };

/**
 * The conversation as one data block. `attached` are the images sent with this
 * request, `failed` the ones that didn't load; any other media is described by
 * its alt text only.
 */
export function threadBlock(view: ThreadView, images: { attached?: ImageSlot[]; failed?: ImageCandidate[] } = {}, now: number = Date.now()): string {
  const attached = new Map((images.attached ?? []).map((s) => [`${s.postId}:${s.index}`, s]));
  const failed = new Set((images.failed ?? []).map((s) => `${s.postId}:${s.index}`));
  const out: string[] = ['<x_thread>'];
  for (const p of view.posts) {
    const attrs = [
      `ref="${p.ref}"`,
      `role="${p.role}"`,
      `author="@${p.handle}"`,
      `name="${attr(p.name)}"`,
      p.mine ? 'by_user="yes"' : '',
      p.replyingTo ? `replying_to="@${p.replyingTo}"` : '',
      p.createdAt ? `posted="${agoLong(p.createdAt, now)} ago"` : '',
    ].filter(Boolean);
    out.push(`<post ${attrs.join(' ')}>`);
    out.push(p.text || '(no text)');
    p.media.forEach((m, index) => {
      const key = `${p.id}:${index}`;
      const alt = m.alt ? ` Alt text: ${m.alt}` : '';
      const slot = attached.get(key);
      if (slot) out.push(`[image ${slot.n}: ${KIND_WORD[m.kind]}, attached.${alt}]`);
      else if (failed.has(key)) out.push(`[${KIND_WORD[m.kind]}: couldn't be loaded.${alt}]`);
      else out.push(`[${KIND_WORD[m.kind]}, not shown.${alt}]`);
    });
    for (const link of p.links) out.push(`[link: ${link}]`);
    if (p.card) out.push(`[link card: ${p.card}]`);
    out.push('</post>');
  }
  out.push('</x_thread>');
  return out.join('\n');
}

/** How the prompts name a post: "p3 (@rarabuilds, Rara Prameswari)". */
export function postLabel(p: ThreadPost): string {
  return `${p.ref} (@${p.handle}, ${p.name})`;
}

/** The focal post's own words plus its quoted post and follow-ups: what decides the reply's language. */
export function replyLangText(view: ThreadView): string {
  return view.posts
    .filter((p) => p.role !== 'earlier')
    .map((p) => p.text)
    .join('\n');
}
