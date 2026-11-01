// "Worth a reply": the ranked queue. Tabs filter it (Picks by score, the rest
// by where X showed the post); the status line says what Kotodama just read;
// each item carries the one-line reason it's here.

import { useEffect, useRef, type KeyboardEvent } from 'react';
import { ago } from '@shared/format';
import type { Post, QueueItem } from '@shared/types';
import { Icon } from '@/components/Icon';
import { Avatar, Empty, Kbd } from '@/components/ui';
import { navigate, openOverlay, openPost, useApp } from '@/lib/store';
import { TABS, describeMedia, htmlLang, inTab, lastReadLine, type TabId } from './model';

const TAB_EMPTY: Record<TabId, { title: string; body: string }> = {
  picks: { title: 'No picks right now', body: 'Nothing scores high enough yet. The other tabs list the rest of your queue.' },
  'for-you': { title: 'Nothing from For You', body: 'Posts show up here as X loads your For You column in Deck.' },
  mentions: { title: 'No mentions waiting', body: 'Replies and mentions show up here as X loads your Mentions column.' },
  lists: { title: 'Nothing from your lists', body: 'Add a List column in Deck, and its posts show up here.' },
};

export function Queue({ live, visible, tab, openPostId }: { live: QueueItem[]; visible: QueueItem[]; tab: TabId; openPostId: string | null }) {
  const posts = useApp((s) => s.posts);
  const status = useApp((s) => s.status);
  const columns = useApp((s) => s.settings.columns);
  const rulesOpen = useApp((s) => s.overlay?.id === 'rules');
  const listRef = useRef<HTMLDivElement>(null);
  const picks = live.filter((q) => inTab(q, 'picks')).length;
  const mentions = live.filter((q) => inTab(q, 'mentions')).length;
  const warn = !!status && /^(Paused|Sign in)/.test(status);

  // J/K and "open next" can land on an item scrolled out of view.
  useEffect(() => {
    listRef.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' });
  }, [openPostId, tab]);

  const onTabKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = TABS.findIndex((t) => t.id === tab);
    const to = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? TABS.length - 1 : null;
    if (to === null) return;
    e.preventDefault();
    const next = TABS[(to + TABS.length) % TABS.length].id;
    navigate('desk', next);
    document.getElementById(`qtab-${next}`)?.focus();
  };

  const panel = { id: 'qpanel', role: 'tabpanel', 'aria-labelledby': `qtab-${tab}` } as const;
  let body;
  if (!live.length) {
    const all = Object.values(posts);
    const from = columns.filter((c) => !c.paused && all.some((p) => p.sources.some((s) => s.columnId === c.id))).map((c) => c.title);
    body = (
      <div className="body center" {...panel}>
        <Empty icon="check" title="You're caught up">
          <p>{lastReadLine(all.map((p) => p.capturedAt), from.length ? from : columns.filter((c) => !c.paused).map((c) => c.title))}</p>
        </Empty>
      </div>
    );
  } else if (!visible.length) {
    body = (
      <div className="body center" {...panel}>
        <Empty icon="check" title={TAB_EMPTY[tab].title}>
          <p>{TAB_EMPTY[tab].body}</p>
        </Empty>
      </div>
    );
  } else {
    body = (
      <div className="list" ref={listRef} {...panel}>
        {visible.map((q) => (
          <Item key={q.postId} item={q} post={posts[q.postId]} current={q.postId === openPostId} />
        ))}
      </div>
    );
  }

  return (
    <section className="sheet q" aria-label="Worth a reply">
      <header className="sh">
        <h2>Worth a reply</h2>
        <span className="ct">{picks}</span>
        <span className="grow" />
        <button type="button" className="ib" aria-label="What counts as worth a reply" aria-haspopup="dialog" aria-expanded={rulesOpen} onClick={() => openOverlay('rules')}>
          <Icon name="filter" />
        </button>
      </header>
      <div className="tabs" role="tablist" aria-label="Sources" onKeyDown={onTabKey}>
        {TABS.map((t) => {
          const n = t.id === 'picks' ? picks : t.id === 'mentions' ? mentions : 0;
          return (
            <button
              key={t.id}
              id={`qtab-${t.id}`}
              type="button"
              className="tab"
              role="tab"
              aria-selected={t.id === tab}
              aria-controls="qpanel"
              tabIndex={t.id === tab ? 0 : -1}
              onClick={() => navigate('desk', t.id)}
            >
              {t.label}
              {t.count && n > 0 ? <em>{n}</em> : null}
            </button>
          );
        })}
      </div>
      {status ? (
        <p className="status" role="status">
          <Icon name={warn ? 'alert' : 'spark'} className={warn ? 'warn' : undefined} />
          {status}
        </p>
      ) : null}
      {body}
      <footer className="qf">
        <span>
          <Kbd>J</Kbd>
          <Kbd>K</Kbd>Move
        </span>
        <span>
          <Kbd>R</Kbd>Reply
        </span>
        <span>
          <Kbd>E</Kbd>Skip
        </span>
      </footer>
    </section>
  );
}

function Item({ item, post, current }: { item: QueueItem; post: Post; current: boolean }) {
  return (
    <button type="button" className="item" aria-current={current ? 'true' : undefined} onClick={() => void openPost(item.postId)}>
      <Avatar who={post.author} />
      <span>
        <span className="nm">
          <b>{post.author.name}</b>
          <time dateTime={post.createdAt}>{ago(post.createdAt)}</time>
        </span>
        <span className="ex" lang={htmlLang(post.lang)}>
          {post.text || describeMedia(post)}
        </span>
        <span className="rs">{item.summary}</span>
      </span>
    </button>
  );
}
