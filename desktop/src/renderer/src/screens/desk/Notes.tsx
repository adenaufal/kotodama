// "Kotodama's reading": the margin notes beside the conversation. Each note
// sits level with what it talks about (its data-for matches a data-anchor in
// the page) and pushes the next one down rather than overlapping it. Ported
// from placeNotes() in design/prototype/proto.js.

import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { Conversation, DraftSet, Reading, ReadingNote } from '@shared/types';
import { Icon } from '@/components/Icon';
import { reportError, useApp } from '@/lib/store';
import { firstMediaPost, fixedLine, readingLine, remainingLine, stillFixed, type Anchors } from './model';
import { flushDraftEdit } from './Reply';

export function Notes({
  readRef,
  postId,
  convo,
  reading,
  notes,
  drafts,
  anchors,
}: {
  readRef: RefObject<HTMLDivElement | null>;
  postId: string;
  convo: Conversation;
  reading?: Reading;
  /** The reading's notes, empty while it reads. */
  notes: ReadingNote[];
  drafts?: DraftSet;
  anchors: Anchors;
}) {
  const antiSlop = useApp((s) => s.settings.ai.antiSlop);
  /** The draft whose pre-check text is showing. */
  const [original, setOriginal] = useState<string | null>(null);
  useNotePlacement(readRef);

  const status = reading?.status ?? 'reading';
  const draft = drafts && drafts.status !== 'drafting' ? drafts.drafts[drafts.index] : undefined;
  const slop = draft && antiSlop !== 'off' ? draft.slop : undefined;
  const fixed = slop ? stillFixed(slop) : [];
  const media = firstMediaPost(convo);
  const retry = () => void window.koto.desk.retryReading(postId).catch(reportError);
  const rewrite = () => {
    flushDraftEdit();
    void window.koto.desk.rewrite(postId, drafts?.index ?? 0).catch(reportError);
  };

  return (
    <aside className="notes" aria-label="Kotodama's reading">
      <p className="nh">
        <Icon name="spark" />
        Kotodama's reading
      </p>

      {status === 'reading' ? (
        <div className="note" data-for="focal-text" role="status">
          <b>{readingLine(convo)}</b>
          <span className="sk" style={{ width: '100%', marginTop: 12 }} />
          <span className="sk" style={{ width: '86%', marginTop: 9 }} />
          <span className="sk" style={{ width: '64%', marginTop: 9 }} />
        </div>
      ) : null}
      {status === 'failed' ? (
        <div className="note" data-for="focal-text">
          <b>Couldn't read the thread</b>
          {reading?.error ?? 'Something went wrong while reading.'}{' '}
          <button type="button" className="link" onClick={retry}>
            Try again
          </button>
        </div>
      ) : null}
      {status === 'done' && reading?.imageStatus === 'failed' ? (
        <div className="note" data-for={media ? `media:${media.id}` : 'focal-text'}>
          <b>{media && media.media.length > 1 ? "Couldn't read the images" : "Couldn't read the image"}</b>
          Drafts use the post text only.{' '}
          <button type="button" className="link" onClick={retry}>
            Try again
          </button>
        </div>
      ) : null}

      {notes.map((n) => (
        <div key={n.id} className="note" data-for={anchors.noteAnchor.get(n.id) ?? `post:${convo.focal.id}`}>
          <b>{n.title}</b>
          {n.body}
        </div>
      ))}

      {draft?.note ? (
        <div className="note" data-for="draft">
          <b>Your draft</b>
          {draft.note}
        </div>
      ) : null}
      {draft && slop && fixed.length ? (
        <div className="note" data-for="draft">
          <b>Plain words</b>
          {fixedLine(fixed)}
          {slop.original ? (
            <>
              {' '}
              <button type="button" className="link" aria-expanded={original === draft.id} onClick={() => setOriginal(original === draft.id ? null : draft.id)}>
                {original === draft.id ? 'Hide original' : 'Show original'}
              </button>
            </>
          ) : null}
          {slop.original && original === draft.id ? <p className="orig">{slop.original}</p> : null}
        </div>
      ) : null}
      {slop?.remaining.length ? (
        <div className="note" data-for="draft">
          <b>Still sounds generic</b>
          {remainingLine(slop.remaining)}{' '}
          <button type="button" className="link" onClick={rewrite}>
            Rewrite
          </button>
        </div>
      ) : null}
    </aside>
  );
}

/**
 * Keep the notes level with their anchors: after every render, when the
 * thread changes size (an image, a longer draft, unfolded posts), and once
 * the fonts have loaded.
 */
function useNotePlacement(readRef: RefObject<HTMLDivElement | null>): void {
  useLayoutEffect(() => {
    if (readRef.current) placeNotes(readRef.current);
  });

  const raf = useRef(0);
  useEffect(() => {
    const read = readRef.current;
    if (!read) return;
    const schedule = () => {
      if (!raf.current) {
        raf.current = requestAnimationFrame(() => {
          raf.current = 0;
          placeNotes(read);
        });
      }
    };
    const ro = new ResizeObserver(schedule);
    ro.observe(read);
    const thread = read.querySelector('.thread');
    if (thread) ro.observe(thread);
    void document.fonts?.ready.then(schedule);
    return () => {
      cancelAnimationFrame(raf.current);
      raf.current = 0;
      ro.disconnect();
    };
  }, [readRef]);
}

/** Offset of `el` from the top of `root`, through the offsetParent chain. */
function relTop(el: HTMLElement, root: HTMLElement): number {
  let y = 0;
  let node: HTMLElement | null = el;
  while (node && node !== root) {
    y += node.offsetTop;
    node = node.offsetParent as HTMLElement | null;
  }
  return y;
}

/**
 * Each note goes level with its anchor, below the heading, and at least 14px
 * under the note above it. Notes are stacked in page order of their anchors,
 * so a note is never pushed above the thing it explains. The margin column
 * then grows to fit, so the page scrolls far enough to read the last note.
 */
function placeNotes(read: HTMLElement): void {
  const notes = read.querySelector<HTMLElement>('.notes');
  if (!notes || notes.offsetParent === null) return;
  const anchors = new Map<string, HTMLElement>();
  for (const a of read.querySelectorAll<HTMLElement>('[data-anchor]')) {
    const key = a.dataset.anchor!;
    if (!anchors.has(key) && a.offsetParent !== null) anchors.set(key, a);
  }
  const head = notes.querySelector<HTMLElement>('.nh');
  const base = relTop(notes, read);
  let floor = head ? head.offsetHeight + 12 : 0;
  const placed = [...notes.querySelectorAll<HTMLElement>('.note[data-for]')]
    .map((n, i) => {
      const a = anchors.get(n.dataset.for!);
      return { n, i, at: a ? relTop(a, read) - base : Number.POSITIVE_INFINITY };
    })
    .sort((x, y) => x.at - y.at || x.i - y.i);
  for (const { n, at } of placed) {
    const top = Math.max(Number.isFinite(at) ? at : floor, floor);
    n.style.top = `${top}px`;
    floor = top + n.offsetHeight + 14;
  }
  notes.style.minHeight = `${floor}px`;
}
