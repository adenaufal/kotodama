// Step 6: what was set up, then the first view. Finishing saves the columns
// and topics and sets `onboarded`, which swaps the app to the Shell. The view
// it opens follows the voice choice: Desk, or Deck with the user's profile
// ("Learn from my posts"), or Voices ("Write it myself").

import { useState } from 'react';
import { Icon, type IconName } from '@/components/Icon';
import { errorMessage, navigate, reportError, updateSettings, useApp } from '@/lib/store';
import { PROVIDERS, modelLabel } from '@shared/models';
import type { Provider } from '@shared/types';
import { BackButton, FooterNote, NextButton, type Step } from './parts';
import { buildColumns, sourcesSummary, type SourcesDraft } from './sources';
import { templateOf, type VoiceChoice } from './VoiceStep';

const FINISH: Record<VoiceChoice['kind'], { label: string; icon: IconName }> = {
  template: { label: 'Open Desk', icon: 'desk' },
  learn: { label: 'Open my profile in Deck', icon: 'cols' },
  own: { label: 'Write my voice', icon: 'mic' },
};

/** "Claude Sonnet 5.5" → "Sonnet 5.5"; "Gemini 2.5 Pro" and "GPT-5.2" stay whole. */
function shortModel(provider: Provider, id: string): string {
  const label = modelLabel(provider, id);
  const prefix = `${PROVIDERS[provider].short} `;
  return label.startsWith(prefix) && /^\p{L}/u.test(label.slice(prefix.length)) ? label.slice(prefix.length) : label;
}

function voiceSummary(choice: VoiceChoice): string {
  if (choice.kind === 'learn') return 'From your posts, proposed after you open your profile in Deck';
  if (choice.kind === 'own') return 'You write it next, in Voices';
  const t = templateOf(choice);
  return `${t.voice.name}, from the ${t.label} template`;
}

export function DoneStep({ voice, sources, go, onBack }: { voice: VoiceChoice; sources: SourcesDraft; go: (step: Step) => void; onBack: () => void }) {
  const session = useApp((s) => s.session);
  const ai = useApp((s) => s.settings.ai);
  const key = useApp((s) => s.keys[s.settings.ai.provider]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const columns = buildColumns(sources);
  const signedIn = session.status === 'signed-in';
  const p = ai.provider;
  const writes = `${PROVIDERS[p].name}: ${shortModel(p, ai.writingModel)} writes`;
  // The row truncates, so the key's state goes before the reading model.
  const aiState =
    !key.configured ? { text: `${PROVIDERS[p].name}, no key yet. Add one before drafting.`, ok: false }
    : key.ok === true ? { text: `${writes}, ${shortModel(p, ai.readingModel)} reads images`, ok: true }
    : key.ok === false ? { text: `${writes}. Your provider rejected the key.`, ok: false }
    : { text: `${writes}. Key not tested yet.`, ok: true };
  const rows: { step: Step; title: string; text: string; ok: boolean; change: string }[] = [
    {
      step: 'x',
      title: 'X account',
      text: signedIn ? `${session.account ? `@${session.account.handle}` : 'Your account'}, signed in on this PC` : 'Not signed in. Sign in to X before Kotodama can read anything.',
      ok: signedIn,
      change: 'Change X account',
    },
    {
      step: 'ai',
      title: 'AI',
      ...aiState,
      change: 'Change AI',
    },
    { step: 'voice', title: 'Voice', text: voiceSummary(voice), ok: true, change: 'Change voice' },
    {
      step: 'sources',
      title: 'Sources',
      text: columns.length ? sourcesSummary(columns) : 'None yet. Add columns in Deck to fill your queue.',
      ok: columns.length > 0,
      change: 'Change sources',
    },
  ];

  const finish = async () => {
    setBusy(true);
    setError(null);
    // Set the view first, so the Shell opens straight on it.
    navigate(voice.kind === 'learn' ? 'deck' : voice.kind === 'own' ? 'voices' : 'desk', voice.kind === 'own' ? 'new' : null);
    try {
      await updateSettings({ onboarded: true, columns, queue: { topics: sources.topics } });
    } catch (e) {
      setError(`Couldn't save your setup. ${errorMessage(e)} Try again.`);
      setBusy(false);
      return;
    }
    // Onboarding is gone by now; failures from here show as toasts in the Shell.
    if (voice.kind === 'learn') {
      try {
        await window.koto.voices.learn();
      } catch (e) {
        reportError(e, "Couldn't open your profile.");
      }
    }
  };

  const finishWith = FINISH[voice.kind];
  return (
    <section className="step" aria-labelledby="h-done">
      <div className="ob-body" data-xclip>
        <div className="ob-col mid">
          <h1 className="h1" id="h-done" tabIndex={-1}>
            You're set up
          </h1>
          <p className="lede">Open Desk to see posts worth a reply. Your queue fills as X loads the views you picked.</p>
          <ul className="rows sum">
            {rows.map((r) => (
              <li className="row" key={r.step}>
                <Icon name={r.ok ? 'checkc' : 'alert'} className={r.ok ? undefined : 'todo'} />
                <span className="rt">
                  <b>{r.title}</b>
                  <span title={r.text}>{r.text}</span>
                </span>
                <button type="button" className="btn btn-g btn-sm" aria-label={r.change} onClick={() => go(r.step)}>
                  Change
                </button>
              </li>
            ))}
          </ul>
          <div className="keys">
            <Icon name="keyboard" />
            <b>Desk shortcuts</b>
            <span className="kbd">J</span>
            <span className="kbd">K</span>
            <span className="kl">Move</span>
            <span className="kbd">R</span>
            <span className="kl">Reply</span>
            <span className="kbd">Ctrl K</span>
            <span className="kl">Command</span>
          </div>
        </div>
      </div>
      <footer className="ob-f">
        <BackButton onClick={onBack} />
        <span className="grow" />
        <FooterNote error={error} />
        <NextButton busy={busy} onClick={finish}>
          {busy ? null : <Icon name={finishWith.icon} />}
          {finishWith.label}
        </NextButton>
      </footer>
    </section>
  );
}
