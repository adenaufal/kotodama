// Sent (SCREENS.md §5.5), ported from design/prototype/sent.html: every reply
// Kotodama helped with, newest first, and the conversation each belongs to.
//
// Deep links: #view=sent&section=<entry id> selects an entry; open=clear.

import { Fragment, useEffect, useMemo, useState } from 'react';
import { duration } from '@shared/format';
import type { SentQuery, SentSummary } from '@shared/ipc';
import type { SentEntry, Voice } from '@shared/types';
import { Icon } from '@/components/Icon';
import { Avatar, Banner, Empty, Seg } from '@/components/ui';
import { navigate, openOverlay, reportError, updateSettings, useApp } from '@/lib/store';
import { ClearHistory } from './ClearHistory';
import { STATUS, dayGroup, entryTime, likesAndReplies, rowTime, xLang } from './format';
import { ReplyDetail } from './ReplyDetail';
import './sent.css';

const FILTERS: { value: SentQuery['filter']; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'posted', label: 'Posted' },
  { value: 'not-posted', label: 'Not posted' },
];

/** The voice an entry used, by its current name when it still exists. */
function voiceOf(e: SentEntry, voices: Voice[]): { id?: string; name?: string } {
  const v = e.voiceId ? voices.find((x) => x.id === e.voiceId) : undefined;
  return v ? { id: v.id, name: v.name } : { name: e.voiceName };
}

export function Sent() {
  const sentVersion = useApp((s) => s.sentVersion);
  const section = useApp((s) => s.section);
  const linkVersion = useApp((s) => s.linkVersion);
  const keepHistory = useApp((s) => s.settings.privacy.keepHistory);
  const voices = useApp((s) => s.voices);

  const [filter, setFilter] = useState<SentQuery['filter']>('all');
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [entries, setEntries] = useState<SentEntry[] | null>(null);
  const [total, setTotal] = useState<number | null>(null);
  const [week, setWeek] = useState<SentSummary | null>(null);
  const [picked, setPicked] = useState<string | null>(section);

  useEffect(() => {
    if (section) setPicked(section);
  }, [section, linkVersion]);

  useEffect(() => {
    const t = window.setTimeout(() => setQuery(search.trim()), 150);
    return () => window.clearTimeout(t);
  }, [search]);

  // The count and "This week" cover everything, whatever the filter.
  useEffect(() => {
    let live = true;
    Promise.all([window.koto.sent.list({ filter: 'all' }), window.koto.sent.summary()])
      .then(([all, summary]) => {
        if (!live) return;
        setTotal(all.length);
        setWeek(summary);
      })
      .catch((error) => reportError(error, "Couldn't load Sent."));
    return () => {
      live = false;
    };
  }, [sentVersion]);

  useEffect(() => {
    let live = true;
    window.koto.sent
      .list({ filter, search: query || undefined })
      .then((list) => {
        if (live) setEntries([...list].sort((a, b) => Date.parse(entryTime(b)) - Date.parse(entryTime(a))));
      })
      .catch((error) => reportError(error, "Couldn't load Sent."));
    return () => {
      live = false;
    };
  }, [sentVersion, filter, query]);

  const groups = useMemo(() => {
    const out: { label: string; entries: SentEntry[] }[] = [];
    for (const e of entries ?? []) {
      const label = dayGroup(entryTime(e));
      const last = out[out.length - 1];
      if (last?.label === label) last.entries.push(e);
      else out.push({ label, entries: [e] });
    }
    return out;
  }, [entries]);

  const selected = entries?.find((e) => e.id === picked) ?? entries?.[0] ?? null;
  const selectedVoice = selected ? voiceOf(selected, voices) : undefined;
  const turnOnHistory = () => void updateSettings({ privacy: { keepHistory: true } }).catch((error) => reportError(error));
  const showAll = () => {
    setFilter('all');
    setSearch('');
    setQuery('');
  };

  return (
    <div data-screen="sent">
      <section className="sheet hist" aria-label="Sent">
        <header className="sh">
          <h2>Sent</h2>
          <span className="ct">{total ?? ''}</span>
        </header>

        {total === 0 ? (
          <div className="body center">
            <Empty
              icon="hist"
              title="Nothing sent yet"
              actions={
                <>
                  <button type="button" className="btn btn-p" onClick={() => navigate('desk')}>
                    <Icon name="desk" />
                    Open Desk
                  </button>
                  {keepHistory ? null : (
                    <button type="button" className="btn btn-s" onClick={turnOnHistory}>
                      Keep reply history
                    </button>
                  )}
                </>
              }
            >
              <p>
                {keepHistory
                  ? 'Replies you insert into X show up here, with the conversation they belong to.'
                  : "Reply history is off, so Kotodama doesn't keep the replies you insert into X."}
              </p>
            </Empty>
          </div>
        ) : total !== null ? (
          <>
            {week ? (
              <section className="wk" aria-labelledby="wk-h">
                <h3 id="wk-h">This week</h3>
                <dl>
                  <div>
                    <dt>Replies posted</dt>
                    <dd>{week.posted}</dd>
                  </div>
                  <div>
                    <dt>Drafts not used</dt>
                    <dd>{week.unused}</dd>
                  </div>
                  <div>
                    <dt>Median open-to-post</dt>
                    <dd>{week.medianOpenToPostMs === undefined ? <small>None yet</small> : <Duration ms={week.medianOpenToPostMs} />}</dd>
                  </div>
                </dl>
              </section>
            ) : null}

            {keepHistory ? null : (
              <div className="off">
                <Banner
                  icon="info"
                  action={
                    <button type="button" className="btn btn-s btn-sm" onClick={turnOnHistory}>
                      Turn on
                    </button>
                  }
                >
                  Reply history is off. New replies aren't saved here.
                </Banner>
              </div>
            )}

            <div className="tools">
              <Seg label="Filter by status" value={filter} options={FILTERS} onChange={setFilter} />
              <div className="with-ico">
                <Icon name="search" />
                <input className="input" type="search" placeholder="Search replies" aria-label="Search sent replies" value={search} onChange={(e) => setSearch(e.target.value)} />
              </div>
            </div>

            <div className="list">
              {groups.map((g) => (
                <Fragment key={g.label}>
                  <h3 className="grp">{g.label}</h3>
                  {g.entries.map((e) => (
                    <EntryRow key={e.id} entry={e} voiceName={voiceOf(e, voices).name} current={e.id === selected?.id} onSelect={() => setPicked(e.id)} />
                  ))}
                </Fragment>
              ))}
              {entries && !entries.length ? (
                <div className="center">
                  <Empty
                    icon="search"
                    title="No replies match"
                    actions={
                      <button type="button" className="btn btn-s" onClick={showAll}>
                        Show all replies
                      </button>
                    }
                  >
                    <p>{query ? `Nothing in Sent matches “${query}”.` : filter === 'posted' ? 'None of the replies here were posted yet.' : 'Every reply here was posted.'}</p>
                  </Empty>
                </div>
              ) : null}
            </div>

            <footer className="ft">
              <span>
                <Icon name="monitor" />
                Stored on this PC only
              </span>
              <button type="button" className="btn btn-g btn-sm" onClick={() => openOverlay('clear')}>
                <Icon name="trash" />
                Clear history
              </button>
            </footer>
          </>
        ) : null}
      </section>

      <section className="sheet det" aria-label="Conversation">
        {selected ? (
          <ReplyDetail key={selected.id} entry={selected} voice={selectedVoice?.id && selectedVoice.name ? { id: selectedVoice.id, name: selectedVoice.name } : undefined} />
        ) : (
          <>
            <header className="sh">
              <h2>Conversation</h2>
            </header>
            {total !== null ? (
              <div className="body center">
                <Empty icon="msg" title="Each reply opens here">
                  <p>You'll see the whole conversation, Kotodama's reading in the margin, and how your reply did on X when you last opened it.</p>
                </Empty>
              </div>
            ) : null}
          </>
        )}
      </section>

      <ClearHistory />
    </div>
  );
}

function EntryRow({ entry, voiceName, current, onSelect }: { entry: SentEntry; voiceName?: string; current: boolean; onSelect: () => void }) {
  const status = STATUS[entry.status];
  const when = entryTime(entry);
  const eng = entry.status === 'posted' && entry.engagement ? likesAndReplies(entry.engagement) : '';
  const author = entry.target.author;
  return (
    <button type="button" className="item" aria-current={current ? 'true' : undefined} onClick={onSelect}>
      <Avatar who={author} />
      <span>
        <span className="nm">
          <b>{author.name || `@${author.handle}`}</b>
          <time dateTime={when}>{rowTime(when)}</time>
        </span>
        <span className="tx" lang={xLang(entry.target.lang)}>
          {entry.target.text}
        </span>
        <span className="my">
          <Icon name="reply" />
          <span>
            <span className="sr">Your reply: </span>
            {entry.reply}
          </span>
        </span>
        <span className="st">
          <span className={status.tone ? `lab ${status.tone}` : 'lab'}>
            <span className={status.tone ? `dot ${status.tone}` : 'dot'} aria-hidden="true" />
            {status.label}
          </span>
          {voiceName ? (
            <span>
              <Icon name="mic" />
              <span className="sr">Voice: </span>
              {voiceName}
            </span>
          ) : null}
          {eng ? <span className="eng">{eng}</span> : null}
        </span>
      </span>
    </button>
  );
}

/** "2 min" as 2 <small>min</small>, the way the prototype sets the unit. */
function Duration({ ms }: { ms: number }) {
  return (
    <>
      {duration(ms)
        .split(' ')
        .map((part, i) => (
          <Fragment key={i}>
            {i ? ' ' : null}
            {/^\d+$/.test(part) ? part : <small>{part}</small>}
          </Fragment>
        ))}
    </>
  );
}
