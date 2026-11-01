// Sent's right sheet: the selected reply in its conversation, read-only, in
// Desk's reading layout (desk.html .read/.post). Notes sit in the margin in
// order, with no anchoring.

import { useState } from 'react';
import { ago, agoLong, compact, plural } from '@shared/format';
import type { Media, Post, SentEntry, XAccount } from '@shared/types';
import { Icon, type IconName } from '@/components/Icon';
import { Avatar } from '@/components/ui';
import { navigate, openPost, pushToast, reportError, useApp } from '@/lib/store';
import { STATUS, entryTime, likesAndReplies, xLang } from './format';

export function ReplyDetail({ entry, voice }: { entry: SentEntry; voice?: { id: string; name: string } }) {
  const account = useApp((s) => s.session.account);
  const demo = useApp((s) => s.demo);
  // A reading from this session, if the user opened the post in Desk since starting the app.
  const gist = useApp((s) => s.readings[entry.target.id]?.gist);
  const [earlier, setEarlier] = useState(false);
  const status = STATUS[entry.status];

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(entry.reply);
      pushToast({ kind: 'ok', text: 'Copied your reply.' });
    } catch (error) {
      reportError(error, "Couldn't copy the reply.");
    }
  };
  const openOnX = () => void window.koto.app.openExternal(entry.replyUrl ?? entry.target.url).catch((error) => reportError(error));

  const notes: { title: string; body: string }[] = [];
  if (gist) notes.push({ title: 'What you were answering', body: gist });
  if (entry.status === 'posted' && entry.engagement) notes.push({ title: 'How it landed', body: landed(entry.engagement) });

  const ancestors = entry.ancestors;
  const faces = ancestors.map((p) => p.author).filter((a, i, all) => all.findIndex((b) => b.handle === a.handle) === i);

  return (
    <>
      <header className="sh">
        <h2>Reply to @{entry.target.author.handle}</h2>
        <span className={status.tone ? `stl ${status.tone}` : 'stl'}>
          <span className={status.tone ? `dot ${status.tone}` : 'dot'} aria-hidden="true" />
          {status.label}
        </span>
        <span className="grow" />
        <button type="button" className="btn btn-g" onClick={copy}>
          <Icon name="copy" />
          Copy reply
        </button>
        <button type="button" className="btn btn-s" onClick={openOnX}>
          <Icon name="ext" />
          Open on X
        </button>
        <button type="button" className="btn btn-p" onClick={() => void openPost(entry.target.id)}>
          <Icon name="spark" />
          Draft a follow-up
        </button>
      </header>

      <div className="scroll">
        <div className="read">
          <div className="thread">
            {ancestors.length && !earlier ? (
              <div className="post earlier">
                <div className="gut">
                  <span className="face" aria-hidden="true">
                    {faces.slice(0, 2).map((a) => (
                      <Avatar key={a.handle} who={a} size="s" />
                    ))}
                  </span>
                  <span className="ln" />
                </div>
                <button type="button" onClick={() => setEarlier(true)}>
                  {plural(ancestors.length, 'earlier post')} in this thread
                </button>
              </div>
            ) : null}
            {earlier ? ancestors.map((p) => <PostView key={p.id} post={p} demo={demo} />) : null}
            <PostView post={entry.target} demo={demo} />
            <MyReply entry={entry} account={account} voice={voice} />
          </div>

          {notes.length ? (
            <aside className="notes" aria-label="Kotodama's reading">
              <p className="nh">
                <Icon name="spark" />
                Kotodama's reading
              </p>
              {notes.map((n) => (
                <p key={n.title} className="note flow">
                  <b>{n.title}</b>
                  {n.body}
                </p>
              ))}
            </aside>
          ) : null}
        </div>
      </div>
    </>
  );
}

/** "12 likes, 2 replies, seen 30 minutes ago." */
function landed(g: NonNullable<SentEntry['engagement']>): string {
  const counts = likesAndReplies(g) || 'No likes or replies yet';
  return `${counts.charAt(0).toUpperCase()}${counts.slice(1)}, seen ${agoLong(g.seenAt)} ago.`;
}

/** A post above the user's reply. Every one of them leads down to the next. */
function PostView({ post, demo }: { post: Post; demo: boolean }) {
  const m = post.metrics;
  return (
    <article className="post">
      <div className="gut">
        <Avatar who={post.author} size="l" />
        <span className="ln to-next" />
      </div>
      <div>
        <p className="p-h">
          <b>{post.author.name || `@${post.author.handle}`}</b>
          <span>@{post.author.handle}</span>
          <time dateTime={post.createdAt}>{ago(post.createdAt)}</time>
        </p>
        {post.text ? (
          <p className="p-t" lang={xLang(post.lang)}>
            {post.text}
          </p>
        ) : null}
        {post.media.length ? <MediaGrid media={post.media} demo={demo} /> : null}
        {post.quoted ? (
          <div className="qt">
            <p className="qt-h">
              <b>{post.quoted.author.name}</b>
              <span>@{post.quoted.author.handle}</span>
            </p>
            <p className="qt-t" lang={xLang(post.quoted.lang)}>
              {post.quoted.text}
            </p>
          </div>
        ) : null}
        <p className="stats">
          <Stat icon="reply" n={m.replies} label="replies" />
          <Stat icon="rt" n={m.reposts} label="reposts" />
          <Stat icon="heart" n={m.likes} label="likes" />
          {m.views !== undefined ? <Stat icon="views" n={m.views} label="views" /> : null}
        </p>
      </div>
    </article>
  );
}

function Stat({ icon, n, label }: { icon: IconName; n: number; label: string }) {
  return (
    <span>
      <Icon name={icon} />
      <b>{compact(n)}</b>
      <span className="sr"> {label}</span>
    </span>
  );
}

/** Photos, and the poster frame of videos and GIFs. Demo runs show the alt text instead of loading X's CDN. */
function MediaGrid({ media, demo }: { media: Media[]; demo: boolean }) {
  const shown = media.slice(0, 4);
  return (
    <div className={`media n${shown.length}`}>
      {shown.map((m, i) => (
        <span key={i} className="md">
          {demo ? (
            <span className="ph" role="img" aria-label={m.alt || 'Image'}>
              {m.alt || 'Image'}
            </span>
          ) : (
            <img
              src={m.url}
              alt={m.alt ?? ''}
              loading="lazy"
              referrerPolicy="no-referrer"
              style={shown.length === 1 && m.width && m.height ? { aspectRatio: `${m.width} / ${m.height}` } : undefined}
            />
          )}
          {m.kind !== 'photo' ? <span className="md-kind">{m.kind === 'gif' ? 'GIF' : 'Video'}</span> : null}
        </span>
      ))}
    </div>
  );
}

function MyReply({ entry, account, voice }: { entry: SentEntry; account?: XAccount; voice?: { id: string; name: string } }) {
  const posted = entry.status === 'posted';
  const g = entry.engagement;
  const when = entryTime(entry);
  const line: Record<SentEntry['status'], { icon: IconName; text: string; label: string }> = {
    posted: { icon: 'checkc', text: `Posted ${agoLong(entry.postedAt)} ago from Kotodama.`, label: 'Your reply, posted' },
    inserted: { icon: 'insert', text: `Inserted into X ${agoLong(entry.insertedAt ?? entry.openedAt)} ago, not posted.`, label: 'Your reply, inserted but not posted' },
    drafted: { icon: 'edit', text: 'Drafted only, never inserted into X.', label: 'Your draft, never inserted' },
  };
  const l = line[entry.status];
  const tone = STATUS[entry.status].tone;
  const voiceName = voice?.name ?? entry.voiceName;

  return (
    <article className="post mine" aria-label={l.label}>
      <div className="gut">
        <Avatar who={account ?? { name: 'You', handle: '' }} size="l" me />
      </div>
      <div>
        <p className="p-h">
          <b>You</b>
          {account ? <span>@{account.handle}</span> : null}
          <time dateTime={when}>{ago(when)}</time>
        </p>
        {posted ? (
          <p className="p-t">{entry.reply}</p>
        ) : (
          <div className="draft">
            <p>{entry.reply}</p>
          </div>
        )}
        {posted && g ? (
          <p className="stats">
            <Stat icon="reply" n={g.replies} label="replies" />
            <Stat icon="rt" n={g.reposts} label="reposts" />
            <Stat icon="heart" n={g.likes} label="likes" />
          </p>
        ) : null}
        <p className={tone ? `pm ${tone}` : 'pm'}>
          <Icon name={l.icon} />
          {l.text}
          {voiceName ? ' Voice: ' : null}
          {voice ? (
            <button type="button" className="link" onClick={() => navigate('voices', voice.id)}>
              {voice.name}
            </button>
          ) : (
            voiceName
          )}
        </p>
      </div>
    </article>
  );
}
