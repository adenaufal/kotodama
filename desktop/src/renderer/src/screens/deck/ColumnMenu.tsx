// A column's menu (Overlay 'colmenu'), right-aligned under the column's menu
// button: move, refresh, pause Kotodama's reading, remove.

import { useLayoutEffect, useState, type KeyboardEvent } from 'react';
import { Icon } from '@/components/Icon';
import { closeOverlay, reportError, useApp } from '@/lib/store';

const MENU_WIDTH = 248;

export function ColumnMenu({ columnId }: { columnId: string }) {
  const columns = useApp((s) => s.settings.columns);
  const at = useAnchor(columnId);
  const index = columns.findIndex((c) => c.id === columnId);
  const column = columns[index];
  if (!column) return null;

  const run = (failed: string, action: () => Promise<unknown>) => {
    closeOverlay();
    action().catch((error: unknown) => reportError(error, failed));
  };
  const { columns: api } = window.koto;

  return (
    <div
      className="pop colmenu"
      role="menu"
      aria-label={`${column.title} column`}
      style={at ? { left: at.left, top: at.top } : { visibility: 'hidden' }}
      onKeyDown={moveFocus}
    >
      {index > 0 ? (
        <button type="button" className="mi" role="menuitem" onClick={() => run("Couldn't move the column.", () => api.move(column.id, -1))}>
          <Icon name="arrow" className="mirror" />
          Move left
        </button>
      ) : null}
      {index < columns.length - 1 ? (
        <button type="button" className="mi" role="menuitem" onClick={() => run("Couldn't move the column.", () => api.move(column.id, 1))}>
          <Icon name="arrow" />
          Move right
        </button>
      ) : null}
      <button type="button" className="mi" role="menuitem" onClick={() => run("Couldn't refresh the column.", () => api.refresh(column.id))}>
        <Icon name="retry" />
        Refresh
      </button>
      <button
        type="button"
        className="mi mi-2"
        role="menuitem"
        onClick={() => run("Couldn't change the column.", () => api.setPaused(column.id, !column.paused))}
      >
        <Icon name="spark" />
        {column.paused ? (
          <span>
            Resume Kotodama reading<span className="meta">Kotodama reads this column again</span>
          </span>
        ) : (
          <span>
            Pause Kotodama reading<span className="meta">Kotodama ignores this column</span>
          </span>
        )}
      </button>
      <div className="msep" role="separator" />
      <button type="button" className="mi danger" role="menuitem" onClick={() => run("Couldn't remove the column.", () => api.remove(column.id))}>
        <Icon name="trash" />
        Remove column
      </button>
    </div>
  );
}

/** Where the menu goes: its right edge on the button's, 5px below it. */
function useAnchor(columnId: string): { left: number; top: number } | null {
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    const button = document.querySelector<HTMLElement>(`[data-colmenu="${CSS.escape(columnId)}"]`);
    if (!button) return;
    const r = button.getBoundingClientRect();
    setAt({ left: Math.max(8, Math.round(r.right - MENU_WIDTH)), top: Math.round(r.bottom + 5) });
  }, [columnId]);
  return at;
}

/** Arrow keys, Home and End move between the menu's items. */
function moveFocus(e: KeyboardEvent<HTMLDivElement>): void {
  const items = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('.mi:not(:disabled)')];
  if (!items.length) return;
  const i = items.indexOf(document.activeElement as HTMLButtonElement);
  const next =
    e.key === 'ArrowDown' ? (i + 1) % items.length
    : e.key === 'ArrowUp' ? (i - 1 + items.length) % items.length
    : e.key === 'Home' ? 0
    : e.key === 'End' ? items.length - 1
    : -1;
  if (next < 0) return;
  e.preventDefault();
  items[next].focus();
}
