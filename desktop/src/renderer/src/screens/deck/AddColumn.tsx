// Add a column (Overlay 'add'): pick a source, give the kinds that need one an
// input (list link, search, @handle), then "Add column". Mounted only while
// open, so every open starts fresh.

import { useState, type FormEvent } from 'react';
import { Icon } from '@/components/Icon';
import { Check } from '@/components/ui';
import { closeOverlay, errorMessage, useApp } from '@/lib/store';
import type { Column } from '@shared/types';
import { FIXED_TITLES, KIND_ICON, isOpen, parseHandle, parseListId, type ColumnKind } from './columns';

const SOURCES: { kind: ColumnKind; label: string; note: string }[] = [
  { kind: 'for-you', label: 'For You', note: 'What X recommends' },
  { kind: 'following', label: 'Following', note: 'Accounts you follow' },
  { kind: 'mentions', label: 'Mentions', note: 'Replies and tags' },
  { kind: 'list', label: 'List', note: 'One of your X lists' },
  { kind: 'search', label: 'Search', note: 'Any search on X' },
  { kind: 'profile', label: 'Profile', note: "One account's posts" },
];

interface Inputs {
  list: string;
  listName: string;
  query: string;
  handle: string;
}

type Draft = { column: Omit<Column, 'id' | 'paused'>; problem?: undefined } | { column?: undefined; problem: string };

function draftColumn(kind: ColumnKind, input: Inputs, columns: Column[]): Draft {
  const fixed = FIXED_TITLES[kind];
  if (fixed) {
    return isOpen(columns, kind) ? { problem: `${fixed} is already open in Deck.` } : { column: { kind, title: fixed } };
  }
  if (kind === 'list') {
    if (!input.list.trim()) return { problem: "Paste the list's link or its number." };
    const id = parseListId(input.list);
    if (!id) return { problem: "That isn't a list link. Copy the list's link on x.com (it looks like x.com/i/lists/158…) or paste its number." };
    if (!input.listName.trim()) return { problem: 'Name the list, so you can tell the columns apart.' };
    if (isOpen(columns, 'list', id)) return { problem: 'This list is already open in Deck.' };
    return { column: { kind, title: input.listName.trim(), param: id } };
  }
  if (kind === 'search') {
    const q = input.query.trim();
    if (!q) return { problem: 'Type what to search X for.' };
    if (isOpen(columns, 'search', q)) return { problem: 'This search is already open in Deck.' };
    return { column: { kind, title: q, param: q } };
  }
  if (!input.handle.trim()) return { problem: "Type the account's handle." };
  const handle = parseHandle(input.handle);
  if (!handle) return { problem: "That isn't an X handle. Handles use letters, numbers and _, like rarabuilds." };
  if (isOpen(columns, 'profile', handle)) return { problem: 'This account is already open in Deck.' };
  return { column: { kind, title: `@${handle}`, param: handle } };
}

export function AddColumn() {
  const columns = useApp((s) => s.settings.columns);
  const [kind, setKind] = useState<ColumnKind>('search');
  const [input, setInput] = useState<Inputs>({ list: '', listName: '', query: '', handle: '' });
  const [read, setRead] = useState(true);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const draft = draftColumn(kind, input, columns);
  // Typing problems wait for the first try; "already open" shows right away.
  const problem = draft.problem && (tried || FIXED_TITLES[kind]) ? draft.problem : null;
  const edit = (patch: Partial<Inputs>) => {
    setInput((v) => ({ ...v, ...patch }));
    setError(null);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (!draft.column || busy) return;
    setBusy(true);
    setError(null);
    try {
      const next = await window.koto.columns.add(draft.column);
      if (!read) await window.koto.columns.setPaused(next[next.length - 1].id, true);
      closeOverlay();
    } catch (err) {
      setError(`Couldn't add the column. ${errorMessage(err)}`);
      setBusy(false);
    }
  };

  return (
    <div className="dialog addcol" role="dialog" aria-modal="true" aria-label="Add a column">
      {/* display: contents, so the dialog's header, body and footer still lay out as its own children */}
      <form className="addcol-f" onSubmit={submit} noValidate>
        <div className="dlg-h">
          <h2>Add a column</h2>
          <button type="button" className="ib" aria-label="Close" onClick={closeOverlay}>
            <Icon name="x" />
          </button>
        </div>
        <div className="dlg-b">
          <p className="lbl" id="add-src-l">
            Show posts from
          </p>
          <div className="src-grid" role="radiogroup" aria-labelledby="add-src-l">
            {SOURCES.map((s) => (
              <label className="choice src" key={s.kind}>
                <input
                  type="radio"
                  name="add-src"
                  checked={kind === s.kind}
                  onChange={() => {
                    setKind(s.kind);
                    setTried(false);
                    setError(null);
                  }}
                />
                <span className="tick" aria-hidden="true">
                  <Icon name="check" />
                </span>
                <span className="src-ic" aria-hidden="true">
                  <Icon name={KIND_ICON[s.kind]} />
                </span>
                <b>{s.label}</b>
                <span className="src-d">{s.note}</span>
              </label>
            ))}
          </div>
  
          {FIXED_TITLES[kind] ? (
            <p className={problem ? 'hint err need' : 'hint need'}>{problem ?? 'Nothing else to set for this column.'}</p>
          ) : null}
          {kind === 'list' ? (
            <div className="need">
              <div className="need-2">
                <div>
                  <label className="lbl" htmlFor="add-list">
                    List link or number
                  </label>
                  <input
                    className={problem && !parseListId(input.list) ? 'input is-err' : 'input'}
                    id="add-list"
                    value={input.list}
                    placeholder="x.com/i/lists/…"
                    spellCheck={false}
                    autoComplete="off"
                    data-autofocus
                    onChange={(e) => edit({ list: e.target.value })}
                  />
                </div>
                <div>
                  <label className="lbl" htmlFor="add-list-name">
                    Name
                  </label>
                  <input className="input" id="add-list-name" value={input.listName} placeholder="Shown on the column" autoComplete="off" onChange={(e) => edit({ listName: e.target.value })} />
                </div>
              </div>
              <p className={problem ? 'hint err' : 'hint'} role={problem ? 'alert' : undefined}>
                {problem ?? 'Lists come from your X account. Copy a list’s link on x.com and paste it here.'}
              </p>
            </div>
          ) : null}
          {kind === 'search' ? (
            <div className="need">
              <label className="lbl" htmlFor="add-q">
                Search X for
              </label>
              <div className="with-ico">
                <Icon name="search" />
                <input
                  className={problem ? 'input is-err' : 'input'}
                  id="add-q"
                  value={input.query}
                  autoComplete="off"
                  data-autofocus
                  onChange={(e) => edit({ query: e.target.value })}
                />
              </div>
              <p className={problem ? 'hint err' : 'hint'} role={problem ? 'alert' : undefined}>
                {problem ?? 'X’s search operators work here too, like lang:id or from:rarabuilds.'}
              </p>
            </div>
          ) : null}
          {kind === 'profile' ? (
            <div className="need">
              <label className="lbl" htmlFor="add-h">
                Account
              </label>
              <div className="with-ico">
                <Icon name="at" />
                <input
                  className={problem ? 'input is-err' : 'input'}
                  id="add-h"
                  value={input.handle}
                  placeholder="handle"
                  spellCheck={false}
                  autoComplete="off"
                  data-autofocus
                  onChange={(e) => edit({ handle: e.target.value })}
                />
              </div>
              <p className={problem ? 'hint err' : 'hint'} role={problem ? 'alert' : undefined}>
                {problem ?? 'To learn your voice from your own posts, use Learn from my posts in Voices.'}
              </p>
            </div>
          ) : null}
  
          <Check checked={read} onChange={setRead} note="Kotodama reads only what X loads while this column is open. It never scrolls on its own.">
            Let Kotodama read this column for picks
          </Check>
          {error ? (
            <p className="hint err" role="alert">
              {error}
            </p>
          ) : null}
        </div>
        <div className="dlg-f">
          <span className="left">
            <Icon name="info" />
            Each column is a full x.com page and uses memory.
          </span>
          <button type="button" className="btn btn-s" onClick={closeOverlay}>
            Cancel
          </button>
          <button type="submit" className="btn btn-p" aria-busy={busy} disabled={busy || !!(FIXED_TITLES[kind] && draft.problem)}>
            <Icon name="plus" />
            Add column
          </button>
        </div>
      </form>
    </div>
  );
}
