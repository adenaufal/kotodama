// "Clear reply history?" (sent.html overlay 'clear'). Sent and Settings >
// Privacy both open it with openOverlay('clear'). Only local history goes.

import { useEffect, useState } from 'react';
import { plural } from '@shared/format';
import { Icon } from '@/components/Icon';
import { Overlay } from '@/components/Overlay';
import { closeOverlay, pushToast, reportError, useApp } from '@/lib/store';
import './sent.css';

export function ClearHistory() {
  const open = useApp((s) => s.overlay?.id === 'clear');
  const [count, setCount] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    let live = true;
    window.koto.sent
      .list({ filter: 'all' })
      .then((all) => {
        if (live) setCount(all.length);
      })
      // Without the count the dialog still says what clearing does.
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [open]);

  const clear = async () => {
    setBusy(true);
    try {
      await window.koto.sent.clear();
      closeOverlay();
      pushToast({ kind: 'ok', text: 'Cleared your reply history on this PC.' });
    } catch (error) {
      reportError(error, "Couldn't clear the history.");
    } finally {
      setBusy(false);
    }
  };

  const what = count === null ? 'the replies' : `the ${plural(count, 'reply', 'replies')}`;
  return (
    <Overlay id="clear">
      <div className="dialog clear-dlg" role="alertdialog" aria-modal="true" aria-labelledby="ch-h" aria-describedby="ch-d">
        <div className="dlg-h">
          <h2 id="ch-h">Clear reply history?</h2>
          <button type="button" className="ib" aria-label="Close" onClick={closeOverlay}>
            <Icon name="x" />
          </button>
        </div>
        <div className="dlg-b">
          <p id="ch-d">
            {count === 0
              ? 'Kotodama has no reply history on this PC, so there is nothing to clear.'
              : `This deletes ${what} Kotodama keeps on this PC, with their drafts and the conversations they belong to. Your voices and settings stay.`}
          </p>
          <div className="banner">
            <Icon name="shield" />
            <span>
              <b>Nothing on X changes.</b> Replies you posted stay on your X profile.
            </span>
          </div>
        </div>
        <div className="dlg-f">
          <span className="left">You can't undo this.</span>
          <button type="button" className="btn btn-s" data-autofocus onClick={closeOverlay}>
            Cancel
          </button>
          <button type="button" className="btn btn-d" disabled={busy || count === 0} aria-busy={busy || undefined} onClick={clear}>
            <Icon name="trash" />
            Clear history
          </button>
        </div>
      </div>
    </Overlay>
  );
}
