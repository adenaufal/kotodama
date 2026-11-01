// First run (SCREENS.md §5.1, design/prototype/onboarding.html): welcome →
// sign in to X → AI → voice → sources → done, on one paper sheet with a
// 6-segment step bar, each step in a centred 560px column. App renders this
// instead of the Shell until settings.onboarded is true.
//
// The step is local state. #step=<welcome|x|x-done|ai|voice|sources|done>
// opens a step directly (QA, screenshots); x-done is the x step once signed in.

import { useEffect, useRef, useState } from 'react';
import { Icon, Logo } from '@/components/Icon';
import { TitleBar } from '@/components/Shell';
import { deepLink, useApp } from '@/lib/store';
import { AiStep } from './AiStep';
import { DoneStep } from './DoneStep';
import { NextButton, type Step } from './parts';
import { SignInStep } from './SignInStep';
import { initialSources, type SourcesDraft } from './sources';
import { SourcesStep } from './SourcesStep';
import { VoiceStep, type VoiceChoice } from './VoiceStep';
import './onboarding.css';

const STEPS: Step[] = ['welcome', 'x', 'ai', 'voice', 'sources', 'done'];

function linkedStep(): Step | null {
  const step = deepLink().get('step');
  if (step === 'x-done') return 'x';
  return STEPS.find((s) => s === step) ?? null;
}

export function Onboarding() {
  const [step, setStep] = useState<Step>(() => linkedStep() ?? 'welcome');
  const linkVersion = useApp((s) => s.linkVersion);
  const signedIn = useApp((s) => s.session.status === 'signed-in');
  const [voice, setVoice] = useState<VoiceChoice>({ kind: 'template', template: 'builder' });
  const [sources, setSources] = useState<SourcesDraft>(() => {
    const s = useApp.getState().settings;
    return initialSources(s.columns, s.queue.topics);
  });

  useEffect(() => {
    const linked = linkedStep();
    if (linked) setStep(linked);
  }, [linkVersion]);

  // On every step change, focus the new heading so screen readers hear where they are.
  const state = step === 'x' && signedIn ? 'x-done' : step;
  const sheet = useRef<HTMLElement>(null);
  const shown = useRef(state);
  useEffect(() => {
    if (shown.current === state) return;
    shown.current = state;
    sheet.current?.querySelector<HTMLElement>('h1')?.focus();
  }, [state]);

  const at = STEPS.indexOf(step);
  const nav = { onBack: () => setStep(STEPS[Math.max(0, at - 1)]), onNext: () => setStep(STEPS[Math.min(STEPS.length - 1, at + 1)]) };

  return (
    <div className="win" data-state={state}>
      <TitleBar bare />
      <div className="main solo">
        <main className="sheet ob" aria-label="Set up Kotodama" ref={sheet}>
          <div className="ob-bar">
            <div className="steps" aria-hidden="true">
              {STEPS.map((s) => (
                <span key={s} />
              ))}
            </div>
            <p className="sn">
              Step {at + 1} of {STEPS.length}
            </p>
          </div>
          {step === 'welcome' ? <Welcome onNext={nav.onNext} /> : null}
          {step === 'x' ? <SignInStep {...nav} /> : null}
          {step === 'ai' ? <AiStep {...nav} /> : null}
          {step === 'voice' ? <VoiceStep value={voice} onChange={setVoice} {...nav} /> : null}
          {step === 'sources' ? <SourcesStep value={sources} onChange={setSources} {...nav} /> : null}
          {step === 'done' ? <DoneStep voice={voice} sources={sources} go={setStep} onBack={nav.onBack} /> : null}
        </main>
      </div>
    </div>
  );
}

function Welcome({ onNext }: { onNext: () => void }) {
  return (
    <section className="step" aria-labelledby="h-welcome">
      <div className="ob-body" data-xclip>
        <div className="ob-col mid">
          <Logo className="hero" />
          <h1 className="h1 mt-24" id="h-welcome" tabIndex={-1}>
            Reply on X in your own words.
          </h1>
          <p className="lede">Kotodama runs X in this window, picks out the posts worth a reply, and drafts one with you.</p>
          <ul className="rows prin">
            <li className="row">
              <span className="ico" aria-hidden="true">
                <Icon name="book" />
              </span>
              <span className="rt">
                <b>Reads the conversation first</b>
                <span>The thread and its images, before it drafts a word.</span>
              </span>
            </li>
            <li className="row">
              <span className="ico" aria-hidden="true">
                <Icon name="mic" />
              </span>
              <span className="rt">
                <b>Drafts in your voice</b>
                <span>Brand voices you define, in English, Indonesian or both.</span>
              </span>
            </li>
            <li className="row">
              <span className="ico" aria-hidden="true">
                <Icon name="send" />
              </span>
              <span className="rt">
                <b>You press Post</b>
                <span>Kotodama never posts. It hands the draft to X's reply box.</span>
              </span>
            </li>
          </ul>
        </div>
      </div>
      <footer className="ob-f">
        <span className="fmeta">Takes about 3 minutes. You can change it all later.</span>
        <span className="grow" />
        <NextButton onClick={onNext}>Set up Kotodama</NextButton>
      </footer>
    </section>
  );
}
