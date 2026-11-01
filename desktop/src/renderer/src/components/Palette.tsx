// Ctrl K command palette (desk.html "palette" overlay): posts in the queue,
// commands for the open post, a search column, and views.

import { useMemo, useState, type ReactNode } from 'react';
import { ago } from '@shared/format';
import type { ViewName } from '@shared/ipc';
import { askFor, closeOverlay, draftNow, get, insertNow, liveQueue, navigate, openPost, reportError, setAsk, useApp } from '@/lib/store';
import { Icon, type IconName } from './Icon';
import { Overlay } from './Overlay';
import { Avatar } from './ui';

interface Entry {
  key: string;
  group: 'In your queue' | 'Commands' | 'Search X' | 'Go to';
  label: ReactNode;
  /** Text the query matches against. */
  match: string;
  icon?: IconName;
  lead?: ReactNode;
  side?: ReactNode;
  run: () => void | Promise<void>;
}

const GO: { view: ViewName; label: string; icon: IconName; keys: string }[] = [
  { view: 'desk', label: 'Desk', icon: 'desk', keys: 'Ctrl 1' },
  { view: 'deck', label: 'Deck', icon: 'cols', keys: 'Ctrl 2' },
  { view: 'voices', label: 'Voices', icon: 'mic', keys: 'Ctrl 3' },
  { view: 'sent', label: 'Sent', icon: 'hist', keys: 'Ctrl 4' },
  { view: 'settings', label: 'Settings', icon: 'gear', keys: 'Ctrl ,' },
];

export function Palette() {
  return (
    <Overlay id="palette" variant="top">
      <PaletteBody />
    </Overlay>
  );
}

function PaletteBody() {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const queue = useApp((s) => s.queue);
  const posts = useApp((s) => s.posts);
  const openPostId = useApp((s) => s.openPostId);
  const drafts = useApp((s) => (openPostId ? s.drafts[openPostId] : undefined));
  const voices = useApp((s) => s.voices);

  const entries = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list: Entry[] = [];
    for (const item of liveQueue(queue).slice(0, 40)) {
      const p = posts[item.postId];
      if (!p) continue;
      list.push({
        key: `post:${p.id}`,
        group: 'In your queue',
        match: `${p.author.name} ${p.author.handle} ${p.text}`,
        lead: <Avatar who={p.author} size="s" />,
        label: (
          <span className="mt">
            <b>{p.author.name}</b>
            {p.text}
          </span>
        ),
        side: <span className="meta">{ago(p.createdAt)}</span>,
        run: () => openPost(p.id),
      });
    }
    if (openPostId) {
      list.push({ key: 'draft', group: 'Commands', match: 'draft replies write', icon: 'spark', label: 'Draft replies', side: <span className="kbd">Ctrl ↵</span>, run: () => { closeOverlay(); void draftNow(); } });
      if (drafts?.drafts.length) {
        list.push({ key: 'insert', group: 'Commands', match: 'insert draft into x reply', icon: 'insert', label: 'Insert draft into X', side: <span className="kbd">Ctrl Shift I</span>, run: () => insertNow() });
      }
      const current = askFor(openPostId).voiceId || voices.find((v) => v.isDefault)?.id;
      for (const v of voices.filter((v) => v.id !== current)) {
        list.push({ key: `voice:${v.id}`, group: 'Commands', match: `switch voice ${v.name}`, icon: 'mic', label: `Switch voice to ${v.name}`, run: () => { setAsk(openPostId, { voiceId: v.id }); closeOverlay(); } });
      }
    }
    if (q) {
      list.push({
        key: 'search',
        group: 'Search X',
        match: q,
        icon: 'search',
        label: `Search X for "${query.trim()}"`,
        side: <span className="meta">Opens a Search column in Deck</span>,
        run: async () => {
          try {
            await window.koto.columns.add({ kind: 'search', title: query.trim(), param: query.trim() });
            navigate('deck');
          } catch (error) {
            reportError(error);
          }
        },
      });
    }
    for (const g of GO) {
      list.push({ key: `go:${g.view}`, group: 'Go to', match: `go ${g.label}`, icon: g.icon, label: g.label, side: <span className="kbd">{g.keys}</span>, run: () => navigate(g.view) });
    }
    if (!q) return list;
    return list.filter((e) => e.group === 'Search X' || e.match.toLowerCase().includes(q));
  }, [query, queue, posts, openPostId, drafts, voices]);

  const run = (i: number) => {
    const e = entries[i];
    if (!e) return;
    void Promise.resolve(e.run()).finally(() => {
      if (get().overlay?.id === 'palette') closeOverlay();
    });
  };

  let lastGroup = '';
  return (
    <div className="dialog palette" role="dialog" aria-label="Command palette">
      <div className="pal-in">
        <Icon name="search" />
        <input
          autoFocus
          value={query}
          placeholder="Search X, jump to a post, or run a command"
          aria-label="Search X, jump to a post, or run a command"
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setActive((a) => Math.min(entries.length - 1, a + 1));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setActive((a) => Math.max(0, a - 1));
            } else if (e.key === 'Enter') {
              e.preventDefault();
              run(active);
            }
          }}
        />
        <span className="kbd">Esc</span>
      </div>
      <div className="pal-list" role="listbox">
        {entries.map((e, i) => {
          const head = e.group !== lastGroup ? <p className="mh">{e.group}</p> : null;
          lastGroup = e.group;
          return (
            <div key={e.key}>
              {head}
              <button type="button" className="mi" role="option" aria-selected={i === active} onMouseMove={() => setActive(i)} onClick={() => run(i)}>
                {e.lead ?? (e.icon ? <Icon name={e.icon} /> : null)}
                {e.label}
                {e.side}
              </button>
            </div>
          );
        })}
        {!entries.length ? <p className="mh">Nothing matches.</p> : null}
      </div>
      <div className="pal-f">
        <span>
          <span className="kbd">↑</span>
          <span className="kbd">↓</span>Move
        </span>
        <span>
          <span className="kbd">↵</span>Open
        </span>
        <span>
          <span className="kbd">Esc</span>Close
        </span>
      </div>
    </div>
  );
}
