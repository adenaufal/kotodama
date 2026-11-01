// Desk's two popovers: "What counts as worth a reply" (the queue rules, a short
// version of Settings → Queue) and the brand voice picker in the ask bar.

import { useLayoutEffect, useState, type KeyboardEvent } from 'react';
import type { SettingsPatch } from '@shared/ipc';
import type { QueueRules } from '@shared/types';
import { Icon } from '@/components/Icon';
import { Overlay } from '@/components/Overlay';
import { Check, ChipInput, Seg } from '@/components/ui';
import { closeOverlay, navigate, reportError, setAsk, updateSettings, useApp } from '@/lib/store';
import type { VoiceAnchor } from './AskBar';

const LANGUAGES: { value: QueueRules['languages']; label: string }[] = [
  { value: 'both', label: 'Both' },
  { value: 'en', label: 'English' },
  { value: 'id', label: 'Indonesian' },
];

function saveRules(queue: NonNullable<SettingsPatch['queue']>): void {
  updateSettings({ queue }).catch((error) => reportError(error, "Couldn't save the queue rules."));
}

/** Under the queue's filter button, as in the prototype (the rail and title bar never move). */
const RULES_AT = { left: 73, top: 86 };

export function RulesPopover() {
  const rules = useApp((s) => s.settings.queue);
  return (
    <Overlay id="rules" variant="clear">
      <div className="pop rules" role="dialog" aria-label="What counts as worth a reply" style={RULES_AT}>
        <div className="pop-h">
          <b>What counts as worth a reply</b>
          <button type="button" className="ib ib-sm" aria-label="Close" onClick={closeOverlay}>
            <Icon name="x" />
          </button>
        </div>
        <div className="pop-b">
          <p className="lbl">Topics</p>
          <ChipInput values={rules.topics} onChange={(topics) => saveRules({ topics })} addLabel="Add topic" placeholder="e.g. design systems" />
          <p className="lbl mt-16">Put first</p>
          <Check checked={rules.prefer.questionsToYou} onChange={(on) => saveRules({ prefer: { questionsToYou: on } })}>
            Questions asked to you
          </Check>
          <Check checked={rules.prefer.mentions} onChange={(on) => saveRules({ prefer: { mentions: on } })}>
            Mentions and replies to you
          </Check>
          <Check checked={rules.prefer.mutuals} onChange={(on) => saveRules({ prefer: { mutuals: on } })}>
            People you follow back
          </Check>
          <Check checked={rules.prefer.fresh} onChange={(on) => saveRules({ prefer: { fresh: on } })}>
            Posts under 2 hours old
          </Check>
          <p className="lbl mt-16">Leave out</p>
          <Check checked={rules.skip.giveaways} onChange={(on) => saveRules({ skip: { giveaways: on } })}>
            Giveaways and promos
          </Check>
          <Check checked={rules.skip.bigThreads} onChange={(on) => saveRules({ skip: { bigThreads: on } })}>
            Threads with 300+ replies
          </Check>
          <Check checked disabled note="Managed on X" onChange={() => undefined}>
            Accounts you muted on X
          </Check>
          <p className="lbl mt-16">Languages</p>
          <Seg label="Languages" options={LANGUAGES} value={rules.languages} onChange={(languages) => saveRules({ languages })} />
        </div>
        <div className="pop-f">
          <span className="muted">Changes re-rank the queue right away.</span>
          <button type="button" className="link" onClick={() => navigate('settings', 'queue')}>
            All queue settings
          </button>
        </div>
      </div>
    </Overlay>
  );
}

/** The voice picker, opened from the ask bar. Sets the voice for the open post only. */
export function VoicePopover() {
  const open = useApp((s) => s.overlay?.id === 'voice');
  const data = useApp((s) => s.overlay?.data) as VoiceAnchor | undefined;
  const postId = useApp((s) => s.openPostId);
  const voices = useApp((s) => s.voices);
  const chosen = useApp((s) => (s.openPostId ? s.asks[s.openPostId]?.voiceId : undefined));
  const current = voices.find((v) => v.id === chosen) ?? voices.find((v) => v.isDefault) ?? voices[0];
  // Opened from a deep link there is no click to measure: find the button instead.
  const [at, setAt] = useState<VoiceAnchor | null>(null);
  useLayoutEffect(() => {
    if (!open || data) return;
    const button = document.querySelector('.ask .voice')?.getBoundingClientRect();
    const win = document.querySelector('.win')?.getBoundingClientRect();
    setAt(button && win ? { right: win.right - button.right, bottom: win.bottom - button.top + 6 } : { right: 24, bottom: 120 });
  }, [open, data]);
  const pos = data ?? at;

  const choose = (voiceId: string) => {
    if (postId) setAsk(postId, { voiceId });
    closeOverlay();
  };

  return (
    <Overlay id="voice" variant="clear">
      <div className="pop voice-pop" role="menu" aria-label="Brand voice" style={pos ?? { visibility: 'hidden' }} onKeyDown={moveInMenu}>
        <p className="mh" aria-hidden="true">
          Brand voice
        </p>
        {voices.map((v) => (
          <button
            key={v.id}
            type="button"
            className="mi"
            role="menuitemradio"
            aria-checked={v.id === current?.id}
            data-autofocus={v.id === current?.id ? true : undefined}
            onClick={() => choose(v.id)}
          >
            <Icon name="check" className={v.id === current?.id ? undefined : 'off'} />
            {v.name}
            {v.isDefault ? <span className="meta">Default</span> : null}
          </button>
        ))}
        {voices.length ? <div className="msep" role="separator" /> : null}
        <button type="button" className="mi" role="menuitem" onClick={() => navigate('voices')}>
          <Icon name="mic" />
          {voices.length ? 'Manage voices' : 'Add a voice'}
        </button>
      </div>
    </Overlay>
  );
}

/** Up/Down/Home/End move between a menu's items. */
function moveInMenu(e: KeyboardEvent<HTMLElement>): void {
  const items = [...e.currentTarget.querySelectorAll<HTMLElement>('[role^="menuitem"]:not(:disabled)')];
  const i = items.indexOf(document.activeElement as HTMLElement);
  const to = e.key === 'ArrowDown' ? i + 1 : e.key === 'ArrowUp' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : null;
  if (to === null || !items.length) return;
  e.preventDefault();
  items[(to + items.length) % items.length].focus();
}
