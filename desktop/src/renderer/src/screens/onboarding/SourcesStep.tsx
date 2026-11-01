// Step 5: which x.com views Kotodama ranks posts from. Each one becomes a Deck
// column on "Open Desk"; topics go to settings.queue.topics.

import { useState, type KeyboardEvent, type ReactNode } from 'react';
import { Icon, type IconName } from '@/components/Icon';
import { Chip, ChipInput } from '@/components/ui';
import { useApp } from '@/lib/store';
import { parseListId } from '../deck/columns';
import { BackButton, NextButton, type StepNav } from './parts';
import type { ListSource, SourcesDraft } from './sources';

export function SourcesStep({ value, onChange, onBack, onNext }: { value: SourcesDraft; onChange: (v: SourcesDraft) => void } & StepNav) {
  const handle = useApp((s) => s.session.account?.handle);
  const set = (patch: Partial<SourcesDraft>) => onChange({ ...value, ...patch });

  return (
    <section className="step" aria-labelledby="h-sources">
      <div className="ob-body" data-xclip>
        <div className="ob-col">
          <h1 className="h1" id="h-sources" tabIndex={-1}>
            Where should Kotodama look?
          </h1>
          <p className="lede">Kotodama ranks posts from these X views for your queue. Each one is a column in Deck.</p>
          <div className="rows src">
            <SourceRow id="src-fy" icon="home" title="For You" on={value.forYou} onToggle={(on) => set({ forYou: on })}>
              X's main timeline.
            </SourceRow>
            <SourceRow id="src-fo" icon="users" title="Following" on={value.following} onToggle={(on) => set({ following: on })}>
              Posts from people you follow, newest first.
            </SourceRow>
            <SourceRow id="src-me" icon="at" title="Mentions" on={value.mentions} onToggle={(on) => set({ mentions: on })}>
              {handle ? `Replies to you and posts that mention @${handle}.` : 'Replies to you and posts that mention you.'}
            </SourceRow>
            <SourceRow
              id="src-li"
              icon="list"
              title="Lists"
              on={value.listsOn}
              onToggle={(on) => set({ listsOn: on })}
              extra={
                <ListPicker
                  lists={value.lists}
                  onChange={(lists) => set({ lists, listsOn: lists.length > value.lists.length ? true : value.listsOn })}
                />
              }
            />
            <SourceRow
              id="src-se"
              icon="search"
              title="Search terms"
              on={value.searchOn}
              onToggle={(on) => set({ searchOn: on })}
              extra={
                <ChipInput
                  values={value.searches}
                  addLabel="Add search"
                  placeholder="Search X for…"
                  onChange={(searches) => set({ searches, searchOn: searches.length > value.searches.length ? true : value.searchOn })}
                />
              }
            />
          </div>
          <div className="topics">
            <p className="lbl">
              Topics<span>Posts about these rank higher.</span>
            </p>
            <ChipInput values={value.topics} addLabel="Add topic" placeholder="Topic" onChange={(topics) => set({ topics })} />
          </div>
          <p className="fine mt-24">
            <Icon name="eye" />
            Kotodama only reads these while they're open in the app.
          </p>
        </div>
      </div>
      <footer className="ob-f">
        <BackButton onClick={onBack} />
        <span className="grow" />
        <NextButton onClick={onNext} />
      </footer>
    </section>
  );
}

function SourceRow({
  id,
  icon,
  title,
  on,
  onToggle,
  extra,
  children,
}: {
  id: string;
  icon: IconName;
  title: string;
  on: boolean;
  onToggle: (on: boolean) => void;
  extra?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="row" data-off={on ? undefined : ''}>
      <Icon name={icon} />
      <div className="rt">
        <b id={id}>{title}</b>
        {children ? <span>{children}</span> : null}
        {extra}
      </div>
      <label className="switch">
        <input type="checkbox" role="switch" checked={on} aria-labelledby={id} onChange={(e) => onToggle(e.target.checked)} />
        <span className="track" />
      </label>
    </div>
  );
}

/**
 * Lists by link or number, plus a name for the column. Kotodama never asks X
 * for your lists, so you paste the one you want.
 */
function ListPicker({ lists, onChange }: { lists: ListSource[]; onChange: (lists: ListSource[]) => void }) {
  const [adding, setAdding] = useState(false);
  const [link, setLink] = useState('');
  const [name, setName] = useState('');
  const [tried, setTried] = useState(false);

  const id = parseListId(link);
  const problem = !link.trim()
    ? "Paste the list's link or its number."
    : !id
      ? "That isn't a list link. Copy the list's link on x.com (it looks like x.com/i/lists/158…) or paste its number."
      : lists.some((l) => l.id === id)
        ? 'This list is already added.'
        : !name.trim()
          ? 'Name the list, so you can tell the columns apart.'
          : null;

  const close = () => {
    setAdding(false);
    setLink('');
    setName('');
    setTried(false);
  };
  const add = () => {
    setTried(true);
    if (problem || !id) return;
    onChange([...lists, { id, name: name.trim() }]);
    close();
  };
  const keys = (e: KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      add();
    } else if (e.key === 'Escape') {
      e.stopPropagation();
      close();
    }
  };

  return (
    <>
      <div className="chips">
        {lists.map((l) => (
          <Chip key={l.id} removeLabel={`Remove ${l.name}`} onRemove={() => onChange(lists.filter((x) => x.id !== l.id))}>
            {l.name}
          </Chip>
        ))}
        {adding ? null : (
          <button type="button" className="chip add" onClick={() => setAdding(true)}>
            <Icon name="plus" />
            Add a list
          </button>
        )}
      </div>
      {adding ? (
        <div className="listadd" role="group" aria-label="Add a list">
          <input
            className={tried && problem && !id ? 'input is-err' : 'input'}
            value={link}
            placeholder="List link or number"
            aria-label="List link or number"
            spellCheck={false}
            autoComplete="off"
            autoFocus
            onChange={(e) => setLink(e.target.value)}
            onKeyDown={keys}
          />
          <input
            className={tried && id && !name.trim() ? 'input is-err' : 'input'}
            value={name}
            placeholder="Name"
            aria-label="List name"
            autoComplete="off"
            onChange={(e) => setName(e.target.value)}
            onKeyDown={keys}
          />
          <button type="button" className="btn btn-s" onClick={add}>
            Add
          </button>
          <button type="button" className="ib" aria-label="Cancel adding a list" onClick={close}>
            <Icon name="x" />
          </button>
          {tried && problem ? (
            <p className="hint err" role="alert">
              {problem}
            </p>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
