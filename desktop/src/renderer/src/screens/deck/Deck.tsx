// Deck (SCREENS.md §5.3, design/prototype/deck.html): TweetDeck-style columns,
// each a live x.com view placed over its slot. Columns come from
// settings.columns. The x.com module draws the posts inside the views,
// including Kotodama's picks and "Reply with Kotodama"; Deck paints the column
// chrome, and skeleton posts under each slot while its view loads.

import { useEffect, useLayoutEffect, useRef } from 'react';
import { Icon } from '@/components/Icon';
import { Overlay } from '@/components/Overlay';
import { Banner, Empty } from '@/components/ui';
import { XSlot } from '@/components/XSlot';
import { deepLink, openOverlay, reportError, useApp } from '@/lib/store';
import type { Column, ViewStatus } from '@shared/types';
import { AddColumn } from './AddColumn';
import { ColumnMenu } from './ColumnMenu';
import { KIND_ICON, columnHeading, columnSubtitle } from './columns';
import './deck.css';

export function Deck() {
  const columns = useApp((s) => s.settings.columns);
  const status = useApp((s) => s.session.status);
  const handle = useApp((s) => s.session.account?.handle);
  const views = useApp((s) => s.views);
  const menuFor = useApp((s) => (s.overlay?.id === 'colmenu' ? menuColumn(s.overlay.data, s.settings.columns) : null));
  const cols = useRef<HTMLDivElement>(null);
  const count = useRef(columns.length);

  // A column was added (here, or by "Learn from my posts"): bring it into view.
  useEffect(() => {
    if (columns.length > count.current) cols.current?.scrollTo({ left: cols.current.scrollWidth });
    count.current = columns.length;
  }, [columns.length]);

  // XSlot follows resizes and scrolling, not moves. Moving or removing a column
  // shifts the others sideways at the same size, so a scroll event on the strip
  // makes every slot measure again and its view follows.
  const order = columns.map((c) => c.id).join('\n');
  useLayoutEffect(() => {
    cols.current?.dispatchEvent(new Event('scroll'));
  }, [order]);

  if (status === 'signed-out') {
    return (
      <main className="deck">
        <h1 className="sr">Deck</h1>
        <div className="sheet deck-out">
          <Empty
            icon="lock"
            title="Sign in to X to see your columns"
            actions={
              <button type="button" className="btn btn-p" onClick={() => openOverlay('login')}>
                Sign in to X
              </button>
            }
          >
            <p>Each column is an x.com page, so Deck needs your X session. Your password goes to X, not to Kotodama.</p>
          </Empty>
        </div>
      </main>
    );
  }

  const expired = status === 'expired';
  return (
    <main className="deck" data-state={expired ? 'expired' : undefined}>
      <h1 className="sr">Deck</h1>
      {expired ? (
        <Banner
          kind="warn"
          icon="alert"
          action={
            <button type="button" className="btn btn-s btn-sm" onClick={() => openOverlay('login')}>
              Sign in to X
            </button>
          }
        >
          <b>Your x.com session ended.</b> Columns are paused until you sign in again.
        </Banner>
      ) : null}

      <div className="cols" ref={cols} data-xclip>
        {columns.map((c, i) => (
          <DeckColumn
            key={c.id}
            column={c}
            first={i === 0}
            handle={handle}
            view={views.find((v) => v.id === `col:${c.id}`)}
            expired={expired}
            menuOpen={menuFor === c.id}
          />
        ))}
        {columns.length === 0 ? (
          <section className="sheet xcol none" aria-label="No columns">
            <Empty
              icon="cols"
              title="No columns yet"
              actions={
                <button type="button" className="btn btn-s" onClick={() => openOverlay('add')}>
                  <Icon name="plus" />
                  Add column
                </button>
              }
            >
              <p>Add an x.com view, like For You or a search. Kotodama ranks what it loads for your queue.</p>
            </Empty>
          </section>
        ) : null}
        <div className="ghost">
          <button type="button" className="add-col" aria-haspopup="dialog" onClick={() => openOverlay('add')}>
            <span className="pl" aria-hidden="true">
              <Icon name="plus" />
            </span>
            <span className="vt">Add column</span>
          </button>
        </div>
      </div>

      <Overlay id="add">
        <AddColumn />
      </Overlay>
      <Overlay id="colmenu" variant="clear">
        {menuFor ? <ColumnMenu columnId={menuFor} /> : null}
      </Overlay>
    </main>
  );
}

function DeckColumn({
  column,
  first,
  handle,
  view,
  expired,
  menuOpen,
}: {
  column: Column;
  first: boolean;
  handle?: string;
  view?: ViewStatus;
  expired: boolean;
  menuOpen: boolean;
}) {
  const dot = viewDot(expired, view);
  const titleId = `col-${column.id}-t`;
  return (
    <section className="sheet xcol" aria-labelledby={titleId}>
      <header className="ch">
        <Icon name={KIND_ICON[column.kind]} />
        <div className="ch-t">
          <h2 id={titleId}>{columnHeading(column)}</h2>
          <p>{columnSubtitle(column, handle)}</p>
        </div>
        <span className="tag-x">x.com</span>
        <span className={dot.cls} title={dot.label}>
          <span className="sr">{dot.label}</span>
        </span>
        <button
          type="button"
          className="ib"
          data-colmenu={column.id}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          aria-label={`${column.title} column menu`}
          onClick={() => openOverlay('colmenu', { columnId: column.id })}
        >
          <Icon name="more" />
        </button>
      </header>
      {column.paused ? (
        <p className="pnote">
          <Icon name="spark" />
          Paused. Kotodama ignores what this column loads.
        </p>
      ) : null}
      {/* Frozen while the session is gone: the last snapshot stays, dimmed with the rest. */}
      <XSlot id={`col:${column.id}`} frozen={expired} className="xbody">
        {view?.state === 'error' ? <ColumnError column={column} error={view.error} /> : <Skeleton loading={view?.state !== 'live'} />}
      </XSlot>
      {first ? (
        <p className="cnote">
          <Icon name="info" />
          Each column is a full x.com page and uses memory. Close the ones you don't read.
        </p>
      ) : null}
    </section>
  );
}

function viewDot(expired: boolean, view?: ViewStatus): { cls: string; label: string } {
  if (expired) return { cls: 'dot warn', label: 'Paused' };
  if (view?.state === 'live') return { cls: 'dot ok', label: 'Live' };
  if (view?.state === 'error') return { cls: 'dot err', label: "Didn't load" };
  return { cls: 'dot', label: 'Loading' };
}

// Line widths of the skeleton posts, from the prototype's loading column.
const SKELETON: [string, string, string][] = [
  ['46%', '100%', '74%'],
  ['38%', '96%', '58%'],
  ['52%', '100%', '84%'],
  ['42%', '92%', '66%'],
  ['48%', '100%', '52%'],
  ['36%', '94%', '78%'],
  ['50%', '100%', '62%'],
  ['40%', '90%', '70%'],
  ['44%', '100%', '56%'],
];

/** Painted under the view: shows while x.com loads, and wherever the view is hidden without a snapshot. */
function Skeleton({ loading }: { loading: boolean }) {
  return (
    <div className="skl" aria-busy={loading || undefined}>
      {loading ? (
        <p className="status" role="status">
          <span className="spin" aria-hidden="true" />
          Loading x.com…
        </p>
      ) : null}
      {SKELETON.map(([a, b, c], i) => (
        <div className="skp" aria-hidden="true" key={i}>
          <span className="sk av-sk" />
          <span className="ln-sk">
            <span className="sk" style={{ width: a }} />
            <span className="sk" style={{ width: b }} />
            <span className="sk" style={{ width: c }} />
          </span>
        </div>
      ))}
    </div>
  );
}

function ColumnError({ column, error }: { column: Column; error?: string }) {
  const refresh = () => window.koto.columns.refresh(column.id).catch((e: unknown) => reportError(e, "Couldn't refresh the column."));
  return (
    <div className="cerr" role="alert">
      <Icon name="wifioff" />
      <p>
        <b>x.com didn't load in this column.</b> {error ? `${error} ` : ''}Check your connection, then refresh.
      </p>
      <button type="button" className="btn btn-s btn-sm" onClick={refresh}>
        <Icon name="retry" />
        Refresh
      </button>
    </div>
  );
}

/** The column a menu belongs to: from the click, or #open=colmenu&column=<id> (QA), else the first. */
function menuColumn(data: unknown, columns: Column[]): string | null {
  const fromClick = (data as { columnId?: unknown } | undefined)?.columnId;
  if (typeof fromClick === 'string') return fromClick;
  const fromLink = deepLink().get('column');
  return columns.find((c) => c.id === fromLink)?.id ?? columns[0]?.id ?? null;
}
