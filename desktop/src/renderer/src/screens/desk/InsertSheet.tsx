// "Insert into X": X's own reply box (a native x.com view placed over the
// slot) with the draft pasted in. The user presses Reply there; Kotodama
// never does. If X's box can't open, the sheet offers Copy and Open on X.

import { Icon } from '@/components/Icon';
import { Overlay } from '@/components/Overlay';
import { Banner, Spinner } from '@/components/ui';
import { XSlot } from '@/components/XSlot';
import { closeInsert, pushToast, reportError, useApp } from '@/lib/store';

/** Closing the sheet tells main, which records "Inserted, not posted" unless X confirmed the reply. */
function close(): void {
  closeInsert().catch(reportError);
}

const FOOTER = {
  loading: "Kotodama pastes your draft. It won't press Reply for you.",
  ready: "Kotodama pasted your draft. It won't press Reply for you.",
  failed: 'Nothing was posted.',
  posted: 'Posted on X.',
} as const;

export function InsertSheet() {
  const insert = useApp((s) => s.insert);
  const text = useApp((s) => {
    const ds = insert ? s.drafts[insert.postId] : undefined;
    return ds?.drafts[ds.index]?.text ?? '';
  });

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      pushToast({ kind: 'ok', text: "Reply copied. Paste it into X's reply box." });
    } catch (error) {
      reportError(error, "Couldn't copy the reply.");
    }
  };

  return (
    <Overlay id="insert" onClose={close}>
      <div className="dialog xsheet" role="dialog" aria-label="Insert into X">
        <div className="dlg-h">
          <h2>Insert into X</h2>
          <span className="muted">Check it, then press Reply in X.</span>
          <button type="button" className="ib" aria-label="Back to drafts" onClick={close}>
            <Icon name="x" />
          </button>
        </div>
        <div className="xwrap">
          <p className="xnote">
            <span className="tag-x">x.com</span>
            This is X's own reply box, open inside Kotodama.
          </p>
          {!insert ? (
            <Banner icon="info">Nothing to insert yet. Draft a reply first.</Banner>
          ) : insert.state === 'failed' ? (
            <div className="xfail">
              <Banner
                kind="err"
                icon="alert"
                action={
                  <span className="acts">
                    <button type="button" className="btn btn-s btn-sm" onClick={() => void copy()}>
                      <Icon name="copy" />
                      Copy reply
                    </button>
                    <button type="button" className="btn btn-s btn-sm" onClick={() => void window.koto.desk.openOnX(insert.postId).catch(reportError)}>
                      <Icon name="ext" />
                      Open on X
                    </button>
                  </span>
                }
              >
                <b>X's reply box didn't open.</b> {insert.error ?? 'Try again, or copy the reply and paste it on X.'}
              </Banner>
              {text ? <p className="xfail-text">{text}</p> : null}
            </div>
          ) : (
            <XSlot id="insert" className="xframe">
              <div className="x-wait">
                <Spinner />
                Opening X's reply box…
              </div>
            </XSlot>
          )}
        </div>
        <div className="dlg-f">
          <span className="left">
            <Icon name="shield" />
            {insert ? FOOTER[insert.state] : "Kotodama won't press Reply for you."}
          </span>
          <button type="button" className="btn btn-s" onClick={close}>
            Back to drafts
          </button>
        </div>
      </div>
    </Overlay>
  );
}
