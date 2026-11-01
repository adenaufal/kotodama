// Step 4: how the first voice starts. A template is saved (and made the
// default) on Continue; "Learn from my posts" and "Write it myself" act after
// "Open Desk" (see DoneStep).

import { useState } from 'react';
import { Icon } from '@/components/Icon';
import { errorMessage, get } from '@/lib/store';
import { VOICE_TEMPLATES, type VoiceTemplate } from '@shared/defaults';
import { BackButton, FooterNote, NextButton, type StepNav } from './parts';

export interface VoiceChoice {
  kind: 'learn' | 'template' | 'own';
  /** Kept while another kind is picked, so switching back restores it. */
  template: VoiceTemplate['key'];
}

/** Sample replies that are in Indonesian, for the lang attribute. */
const SAMPLE_LANG: Partial<Record<VoiceTemplate['key'], string>> = { friendly: 'id', formal: 'id' };

export function templateOf(choice: VoiceChoice): VoiceTemplate {
  return VOICE_TEMPLATES.find((t) => t.key === choice.template) ?? VOICE_TEMPLATES[0];
}

/**
 * Save the template's voice and make it the default. A voice with the same
 * name is reused instead (first start already made "Builder voice"), so going
 * back and forth never stacks copies.
 */
async function applyTemplate(template: VoiceTemplate): Promise<void> {
  const voices = get().voices;
  const name = template.voice.name.toLowerCase();
  let id = voices.find((v) => v.name.toLowerCase() === name)?.id;
  if (!id) {
    const before = new Set(voices.map((v) => v.id));
    const after = await window.koto.voices.save(structuredClone(template.voice));
    id = after.find((v) => !before.has(v.id))?.id;
  }
  if (id) await window.koto.voices.setDefault(id);
}

export function VoiceStep({ value, onChange, onBack, onNext }: { value: VoiceChoice; onChange: (v: VoiceChoice) => void } & StepNav) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pick = (patch: Partial<VoiceChoice>) => {
    onChange({ ...value, ...patch });
    setError(null);
  };

  const next = async () => {
    if (value.kind !== 'template') {
      onNext();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await applyTemplate(templateOf(value));
      onNext();
    } catch (e) {
      setError(`Couldn't save the voice. ${errorMessage(e)} Try again.`);
      setBusy(false);
    }
  };

  return (
    <section className="step" aria-labelledby="h-voice">
      <div className="ob-body" data-xclip>
        <div className="ob-col">
          <h1 className="h1" id="h-voice" tabIndex={-1}>
            How do you sound?
          </h1>
          <p className="lede">Drafts follow a brand voice: who's talking, the tone, and words you never use. Pick a starting point. You can edit it later in Voices.</p>
          <div className="vopts" role="radiogroup" aria-label="Start your voice">
            <label className="choice">
              <input type="radio" name="ob-vstart" value="learn" checked={value.kind === 'learn'} onChange={() => pick({ kind: 'learn' })} />
              <span className="tick" aria-hidden="true">
                <Icon name="check" />
              </span>
              <span className="vt">
                <b>Learn from my posts</b>
                <span className="chip rec">Recommended</span>
              </span>
              <span className="vd">When you open your profile in Deck, Kotodama reads your recent posts there and proposes a voice for you to check.</span>
            </label>
            <div className="choice vtpl">
              <label className="vhead">
                <input type="radio" name="ob-vstart" value="template" className="vmain" checked={value.kind === 'template'} onChange={() => pick({ kind: 'template' })} />
                <span className="vt">
                  <b>Start from a template</b>
                </span>
                <span className="vd">Pick one now and adjust it as you go.</span>
              </label>
              <span className="tick" aria-hidden="true">
                <Icon name="check" />
              </span>
              <div className="tpls" role="radiogroup" aria-label="Template">
                {VOICE_TEMPLATES.map((t) => (
                  <label className="tpl" key={t.key}>
                    <input type="radio" name="ob-tpl" value={t.key} checked={value.template === t.key} onChange={() => pick({ template: t.key })} />
                    <b>{t.label}</b>
                    <q lang={SAMPLE_LANG[t.key]}>{t.sample}</q>
                    <Icon name="check" />
                  </label>
                ))}
              </div>
            </div>
            <label className="choice">
              <input type="radio" name="ob-vstart" value="own" checked={value.kind === 'own'} onChange={() => pick({ kind: 'own' })} />
              <span className="tick" aria-hidden="true">
                <Icon name="check" />
              </span>
              <span className="vt">
                <b>Write it myself</b>
              </span>
              <span className="vd">Describe who's talking, set the tone, and list words to avoid.</span>
            </label>
          </div>
        </div>
      </div>
      <footer className="ob-f">
        <BackButton onClick={onBack} />
        <span className="grow" />
        <FooterNote error={error} />
        <NextButton busy={busy} onClick={next} />
      </footer>
    </section>
  );
}
