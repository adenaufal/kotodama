// The user's reply, grown in place as the next post in the thread: "Draft 1 of
// 3" with prev/next, the draft text editable where it sits, Insert into X,
// Rewrite and Copy. While drafting it shows a skeleton with Stop; before that,
// a hint card; a failed draft shows its error with Try again.

import { useCallback, useEffect, useRef, useState } from 'react';
import { xLength } from '@shared/format';
import type { Draft, DraftSet, Reading, XAccount } from '@shared/types';
import { Icon } from '@/components/Icon';
import { Avatar } from '@/components/ui';
import { draftNow, get, insertNow, pushToast, reportError, set, type AppState } from '@/lib/store';

const EDIT_DEBOUNCE_MS = 500;
const LIMIT = 280;

let flushPending: (() => void) | null = null;

/** Save a draft edit still waiting for its debounce. Call before anything reads or replaces the draft. */
export function flushDraftEdit(): void {
  flushPending?.();
}

export function ReplyPost({ postId, drafts, reading, account }: { postId: string; drafts?: DraftSet; reading?: Reading; account?: XAccount }) {
  const drafting = drafts?.status === 'drafting';
  const count = drafts?.drafts.length ?? 0;
  const index = drafts?.index ?? 0;
  const draft = !drafting && count ? drafts?.drafts[index] : undefined;
  const editor = useDraftText(postId, drafts?.requestId ?? '', draft, index);

  // Drafting started or finished below the fold (a long thread): bring the reply into view.
  const ref = useRef<HTMLElement>(null);
  const lastStatus = useRef(drafts?.status);
  useEffect(() => {
    const status = drafts?.status;
    if (status !== lastStatus.current && (status === 'drafting' || status === 'done')) ref.current?.scrollIntoView({ block: 'nearest' });
    lastStatus.current = status;
  }, [drafts?.status]);

  const pick = (to: number) => {
    editor.commit();
    void window.koto.desk.pick(postId, to).catch(reportError);
  };
  const rewrite = () => {
    editor.commit();
    void window.koto.desk.rewrite(postId, index).catch(reportError);
  };
  const insert = () => {
    editor.commit();
    void insertNow(postId);
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(editor.text);
      pushToast({ kind: 'ok', text: 'Reply copied.' });
    } catch (error) {
      reportError(error, "Couldn't copy the reply.");
    }
  };

  let flip;
  if (drafting) {
    flip = (
      <span className="flip">
        <span className="spin" aria-hidden="true" />
        {count ? `Rewriting draft ${index + 1}…` : 'Writing 3 drafts…'}
      </span>
    );
  } else if (draft && count > 1) {
    flip = (
      <span className="flip">
        <button type="button" className="ib" aria-label="Previous draft" disabled={index === 0} onClick={() => pick(index - 1)}>
          <Icon name="left" />
        </button>
        <span aria-live="polite">
          Draft {index + 1} of {count}
        </span>
        <button type="button" className="ib" aria-label="Next draft" disabled={index === count - 1} onClick={() => pick(index + 1)}>
          <Icon name="right" />
        </button>
      </span>
    );
  } else if (draft) {
    flip = <span className="flip">Draft 1 of 1</span>;
  } else {
    flip = <span className="flip">Not drafted yet</span>;
  }

  let body;
  if (drafting) {
    body = (
      <div className="draft" data-anchor="draft" aria-busy="true">
        <div className="skl">
          <span className="sk" style={{ width: '100%' }} />
          <span className="sk" style={{ width: '94%' }} />
          <span className="sk" style={{ width: '97%' }} />
          <span className="sk" style={{ width: '58%' }} />
        </div>
        <div className="dact">
          <button type="button" className="btn btn-p" disabled>
            <Icon name="insert" />
            Insert into X
          </button>
          <button type="button" className="btn btn-g" onClick={() => void window.koto.desk.stop(postId).catch(reportError)}>
            Stop
          </button>
        </div>
      </div>
    );
  } else if (draft) {
    const n = xLength(editor.text);
    body = (
      <div className="draft" data-anchor="draft">
        <textarea
          className="dtext"
          aria-label={count > 1 ? `Draft ${index + 1} of ${count}` : 'Your draft'}
          value={editor.text}
          rows={1}
          onChange={(e) => editor.change(e.target.value)}
          onBlur={editor.commit}
        />
        <div className="dact">
          <button type="button" className="btn btn-p" disabled={!editor.text.trim()} title="Insert into X (Ctrl+Shift+I)" onClick={insert}>
            <Icon name="insert" />
            Insert into X
          </button>
          <button type="button" className="btn btn-s" onClick={rewrite}>
            <Icon name="retry" />
            Rewrite
          </button>
          <button type="button" className="btn btn-g" onClick={() => void copy()}>
            <Icon name="copy" />
            Copy
          </button>
          <span className={n > LIMIT ? 'n over' : 'n'}>
            {n} / {LIMIT}
            {n > LIMIT ? <span className="sr">, over X's limit</span> : null}
          </span>
        </div>
      </div>
    );
  } else if (drafts?.status === 'failed') {
    body = (
      <div className="draft fail" data-anchor="draft" role="alert">
        <Icon name="alert" />
        <span>
          <b>Couldn't draft replies.</b> {drafts.error ?? 'Something went wrong while drafting.'}
        </span>
        <button type="button" className="btn btn-s btn-sm" onClick={() => void draftNow(postId)}>
          Try again
        </button>
      </div>
    );
  } else {
    const stillReading = !reading || reading.status === 'reading';
    body = (
      <div className="draft hint" data-anchor="draft">
        <Icon name="msg" />
        <span>
          {drafts?.status === 'stopped' ? 'Drafting stopped. ' : null}
          Say what you want in the box below, then press Draft replies.
          {stillReading ? ' Kotodama is still reading the thread, so the drafts will wait for it.' : null}
        </span>
      </div>
    );
  }

  return (
    <article className="post mine" aria-label="Your reply, not posted" ref={ref}>
      <div className="gut">
        <Avatar who={{ name: account?.name || 'You', handle: account?.handle ?? '' }} size="l" me />
      </div>
      <div>
        <p className="p-h">
          <b>You</b>
          {account ? <span>@{account.handle}</span> : null}
          {flip}
        </p>
        {body}
      </div>
    </article>
  );
}

interface LocalText {
  /** The draft being edited. */
  id: string;
  /** The store's text when this was last in step with it. */
  base: string;
  text: string;
}

/**
 * The draft text as the user edits it. Typing stays local; after a pause (or
 * on blur, flip, rewrite, insert) it goes to the store and to main, which
 * answers with a fresh anti-slop report. When the store's text changes for
 * another reason (a new draft, a rewrite), the store wins.
 */
function useDraftText(postId: string, requestId: string, draft: Draft | undefined, index: number) {
  const [local, setLocal] = useState<LocalText | null>(null);
  const pending = useRef<Edit | null>(null);
  const timer = useRef(0);

  let current = local;
  if (draft && (!local || local.id !== draft.id || local.base !== draft.text)) {
    current = local && local.id === draft.id && local.text === draft.text ? { ...local, base: draft.text } : { id: draft.id, base: draft.text, text: draft.text };
    setLocal(current);
  }

  const commit = useCallback(() => {
    window.clearTimeout(timer.current);
    const p = pending.current;
    pending.current = null;
    if (p) saveEdit(postId, p);
  }, [postId]);

  useEffect(() => {
    flushPending = commit;
    return () => {
      commit();
      if (flushPending === commit) flushPending = null;
    };
  }, [commit]);

  const change = (text: string) => {
    if (!draft) return;
    setLocal({ id: draft.id, base: current?.base ?? draft.text, text });
    pending.current = { requestId, id: draft.id, index, text };
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(commit, EDIT_DEBOUNCE_MS);
  };

  return { text: current?.text ?? '', change, commit };
}

interface Edit {
  requestId: string;
  id: string;
  index: number;
  text: string;
}

/** Write an edit into the store (so Insert and Copy use it) and to main (which re-checks it for slop). */
function saveEdit(postId: string, { requestId, id: draftId, index, text }: Edit): void {
  const ds = get().drafts[postId];
  const showing = ds?.drafts[index];
  // The drafts were replaced meanwhile (a new set, a rewrite): the edit has nothing to land on.
  if (!ds || ds.requestId !== requestId || !showing || showing.id !== draftId || showing.text === text) return;
  set((s) => withDraft(s, postId, draftId, { text }));
  window.koto.desk.edit(postId, index, text).then(
    (slop) => set((s) => (s.drafts[postId]?.drafts.find((d) => d.id === draftId)?.text === text ? withDraft(s, postId, draftId, { slop }) : {})),
    (error) => reportError(error, "Couldn't save your edit."),
  );
}

function withDraft(s: AppState, postId: string, draftId: string, patch: Partial<Draft>): Partial<AppState> {
  const ds = s.drafts[postId];
  if (!ds) return {};
  return { drafts: { ...s.drafts, [postId]: { ...ds, drafts: ds.drafts.map((d) => (d.id === draftId ? { ...d, ...patch } : d)) } } };
}
