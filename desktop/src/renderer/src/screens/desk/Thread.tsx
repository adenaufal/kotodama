// The conversation as a page: earlier posts folded into one line, the post
// being answered at 18px with its media and numbers, the author's own
// follow-ups, then (as children) the user's reply. Everything here came from
// X, so it renders as text nodes only: no HTML, no links, images only from
// pbs.twimg.com.

import { Fragment, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { ago, compact, plural } from '@shared/format';
import type { Author, Conversation, Media, Post } from '@shared/types';
import { Icon } from '@/components/Icon';
import { Avatar } from '@/components/ui';
import { MAX_TILES, htmlLang, segments, type Anchors, type MarkRange } from './model';

export function ThreadView({
  convo,
  anchors,
  offline,
  showEarlier,
  onShowEarlier,
  showLater,
  onShowLater,
  children,
}: {
  convo: Conversation;
  anchors: Anchors;
  /** Demo runs: sample media URLs are placeholders, never fetched. */
  offline: boolean;
  showEarlier: boolean;
  onShowEarlier: () => void;
  showLater: boolean;
  onShowLater: () => void;
  children: ReactNode;
}) {
  const { focal, ancestors, authorThread } = convo;
  const ref = useRef<HTMLDivElement>(null);
  const later = authorThread.length > 0;

  // The fold button disappears when it opens, so focus moves to the first post it showed.
  const focusFirst = (posts: Post[]) => {
    requestAnimationFrame(() => ref.current?.querySelector<HTMLElement>(`[data-anchor="post:${posts[0]?.id}"]`)?.focus());
  };

  return (
    <div className="thread" ref={ref}>
      {ancestors.length && !showEarlier ? (
        <Fold
          kind="earlier"
          posts={ancestors}
          onOpen={() => {
            onShowEarlier();
            focusFirst(ancestors);
          }}
        />
      ) : null}
      {showEarlier ? ancestors.map((p) => <ThreadPost key={p.id} post={p} anchors={anchors} offline={offline} line="solid" />) : null}

      <article className="post" data-anchor={`post:${focal.id}`} aria-label={`Post by ${focal.author.name}`}>
        <div className="gut">
          <Avatar who={focal.author} size="l" />
          <span className={later ? 'ln to-next' : 'ln dash to-next'} />
        </div>
        <div>
          <PostHead post={focal} />
          {focal.inReplyTo?.handle && !ancestors.length ? <p className="p-to">Replying to @{focal.inReplyTo.handle}</p> : null}
          <PostText post={focal} marks={anchors.marks.get(focal.id)} anchor="focal-text" />
          <Attachments post={focal} anchors={anchors} offline={offline} />
          <Stats post={focal} mark={anchors.stats} />
        </div>
      </article>

      {later && !showLater ? (
        <Fold
          kind="later"
          posts={authorThread}
          onOpen={() => {
            onShowLater();
            focusFirst(authorThread);
          }}
        />
      ) : null}
      {showLater
        ? authorThread.map((p, i) => (
            <ThreadPost key={p.id} post={p} anchors={anchors} offline={offline} line={i === authorThread.length - 1 ? 'dash' : 'solid'} />
          ))
        : null}

      {children}
    </div>
  );
}

/** "2 earlier posts in this thread", or the author's follow-ups under the post. */
function Fold({ kind, posts, onOpen }: { kind: 'earlier' | 'later'; posts: Post[]; onOpen: () => void }) {
  const faces: Author[] = [];
  for (const p of posts) if (faces.length < 2 && !faces.some((a) => a.handle === p.author.handle)) faces.push(p.author);
  const label =
    kind === 'earlier' ? `${plural(posts.length, 'earlier post')} in this thread` : `${plural(posts.length, 'more post')} from ${posts[0].author.name}`;
  return (
    <div className={kind === 'later' ? 'post earlier later' : 'post earlier'} data-anchor={kind}>
      <div className="gut">
        <span className="face" aria-hidden="true">
          {faces.map((a) => (
            <Avatar key={a.handle} who={a} size="s" />
          ))}
        </span>
        <span className={kind === 'later' ? 'ln dash' : 'ln'} />
      </div>
      <button type="button" aria-expanded="false" onClick={onOpen}>
        {label}
      </button>
    </div>
  );
}

/** An earlier post, or one of the author's follow-ups, unfolded. */
function ThreadPost({ post: p, anchors, offline, line }: { post: Post; anchors: Anchors; offline: boolean; line: 'solid' | 'dash' }) {
  return (
    <article className="post anc" data-anchor={`post:${p.id}`} tabIndex={-1} aria-label={`Post by ${p.author.name}`}>
      <div className="gut">
        <Avatar who={p.author} size="l" />
        <span className={line === 'dash' ? 'ln dash to-next' : 'ln to-next'} />
      </div>
      <div>
        <PostHead post={p} />
        <PostText post={p} marks={anchors.marks.get(p.id)} />
        <Attachments post={p} anchors={anchors} offline={offline} />
      </div>
    </article>
  );
}

function PostHead({ post: p }: { post: Post }) {
  return (
    <p className="p-h">
      <b>{p.author.name}</b>
      <span>@{p.author.handle}</span>
      <Time iso={p.createdAt} />
    </p>
  );
}

function Time({ iso }: { iso: string }) {
  const at = Date.parse(iso);
  return (
    <time dateTime={iso} title={Number.isNaN(at) ? undefined : new Date(at).toLocaleString()}>
      {ago(iso)}
    </time>
  );
}

/** Post text with Kotodama's highlights. Each mark is a span the matching margin note aligns to. */
function PostText({ post: p, marks, anchor, className = 'p-t' }: { post: Post; marks?: MarkRange[]; anchor?: string; className?: string }) {
  if (!p.text) return null;
  return (
    <p className={className} lang={htmlLang(p.lang)} data-anchor={anchor}>
      {segments(p.text, marks ?? []).map((s, i) =>
        s.mark ? (
          <span key={i} className="mk" data-anchor={`note:${s.mark.id}`} style={{ '--d': `${s.mark.delay}ms` } as CSSProperties}>
            {s.text}
          </span>
        ) : (
          <Fragment key={i}>{s.text}</Fragment>
        ),
      )}
    </p>
  );
}

/** Media, then the quoted post; a link card only when there is no media (X does the same). */
function Attachments({ post: p, anchors, offline }: { post: Post; anchors: Anchors; offline: boolean }) {
  const card = p.card && (p.card.title || p.card.domain) && !p.media.length ? p.card : undefined;
  return (
    <>
      {p.media.length ? <MediaGrid post={p} rings={anchors.images} offline={offline} /> : null}
      {card ? (
        <div className="lcard">
          <Icon name="link" />
          <span>
            {card.domain ? <small>{card.domain}</small> : null}
            {card.title}
          </span>
        </div>
      ) : null}
      {p.quoted ? <QuotedPost post={p.quoted} anchors={anchors} offline={offline} /> : null}
    </>
  );
}

function QuotedPost({ post: q, anchors, offline }: { post: Post; anchors: Anchors; offline: boolean }) {
  return (
    <div className="qcard" data-anchor={`post:${q.id}`}>
      <p className="q-h">
        <Avatar who={q.author} size="xs" />
        <b>{q.author.name}</b>
        <span>@{q.author.handle}</span>
        <Time iso={q.createdAt} />
      </p>
      <PostText post={q} marks={anchors.marks.get(q.id)} className="q-t" />
      {q.media.length ? <MediaGrid post={q} rings={anchors.images} offline={offline} /> : null}
    </div>
  );
}

function MediaGrid({ post: p, rings, offline }: { post: Post; rings: Set<string>; offline: boolean }) {
  const items = p.media.slice(0, MAX_TILES);
  return (
    <div className={`media n${items.length}`} data-anchor={`media:${p.id}`}>
      {items.map((m, i) => (
        <Tile key={`${i}:${m.url}`} media={m} single={items.length === 1} ring={rings.has(`${p.id}:${i}`)} anchor={`img:${p.id}:${i}`} offline={offline} />
      ))}
    </div>
  );
}

const KIND_LABEL: Record<Media['kind'], string | null> = { photo: null, video: 'Video', gif: 'GIF' };

/** One image, or a video/GIF poster with a small label. Falls back to the alt text when it can't load. */
function Tile({ media, single, ring, anchor, offline }: { media: Media; single: boolean; ring: boolean; anchor: string; offline: boolean }) {
  // Keyed by URL in MediaGrid, so a new image starts with a fresh try.
  const [failed, setFailed] = useState(false);
  const src = offline || failed ? null : imageSrc(media.url, single);
  const kind = KIND_LABEL[media.kind];
  const alt = media.alt?.trim();
  const cls = ['m', src ? null : 'off', ring ? 'flag' : null].filter(Boolean).join(' ');
  return (
    <figure className={cls} data-anchor={anchor} style={src && single ? { aspectRatio: ratio(media) } : undefined}>
      {src ? (
        <img
          src={src}
          alt={alt || (kind ? `${kind} from the post` : 'Image from the post')}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          draggable={false}
          onError={() => setFailed(true)}
        />
      ) : (
        <figcaption>
          <Icon name="image" />
          <span>{alt || `${kind ?? 'Image'} didn't load`}</span>
        </figcaption>
      )}
      {kind ? <span className="m-kind">{kind}</span> : null}
    </figure>
  );
}

/** Only X's own image host, at a size that fits the page column. */
function imageSrc(url: string, large: boolean): string | null {
  if (!/^https:\/\/pbs\.twimg\.com\//.test(url)) return null;
  return url.includes('?') ? url : `${url}?name=${large ? 'medium' : 'small'}`;
}

function ratio(m: Media): number {
  const r = m.width && m.height ? m.width / m.height : 16 / 9;
  return Math.min(2, Math.max(0.8, r));
}

/** Replies, reposts, likes, views. The timing note marks the replies count. */
function Stats({ post: p, mark }: { post: Post; mark?: { delay: number } }) {
  const m = p.metrics;
  const replies = (
    <>
      <b>{compact(m.replies)}</b> {m.replies === 1 ? 'reply' : 'replies'}
    </>
  );
  return (
    <p className="stats" data-anchor={`stats:${p.id}`}>
      <span>
        <Icon name="reply" />
        {mark ? (
          <span className="mk" style={{ '--d': `${mark.delay}ms` } as CSSProperties}>
            {replies}
          </span>
        ) : (
          replies
        )}
      </span>
      <span>
        <Icon name="rt" />
        <b>{compact(m.reposts)}</b>
        <span className="sr"> reposts</span>
      </span>
      <span>
        <Icon name="heart" />
        <b>{compact(m.likes)}</b>
        <span className="sr"> likes</span>
      </span>
      {m.views !== undefined ? (
        <span>
          <Icon name="views" />
          <b>{compact(m.views)}</b>
          <span className="sr"> views</span>
        </span>
      ) : null}
    </p>
  );
}
