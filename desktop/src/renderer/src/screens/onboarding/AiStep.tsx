// Step 3: choose the AI provider and add its key. Picking a provider saves it
// right away (main resets the models to that provider's defaults). "Test key"
// stores a typed key and sends one tiny request; Continue stores it untested.

import { useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/Icon';
import { Spinner } from '@/components/ui';
import { errorMessage, updateSettings, useApp } from '@/lib/store';
import { PROVIDERS, defaultModels, modelLabel } from '@shared/models';
import type { Provider } from '@shared/types';
import { BackButton, FooterNote, NextButton, type StepNav } from './parts';

const ORDER: Provider[] = ['openai', 'gemini', 'claude'];
const KEY_LABEL: Record<Provider, string> = { claude: 'Anthropic API key', openai: 'OpenAI API key', gemini: 'Gemini API key' };

export function AiStep({ onBack, onNext }: StepNav) {
  const ai = useApp((s) => s.settings.ai);
  const stored = useApp((s) => s.keys[s.settings.ai.provider]);
  const provider = ai.provider;
  const [text, setText] = useState('');
  const [busy, setBusy] = useState<'test' | 'next' | null>(null);
  const [error, setError] = useState<string | null>(null);

  // A test that finishes after the user picked another provider says nothing.
  const current = useRef(provider);
  useEffect(() => {
    current.current = provider;
    setText('');
    setError(null);
  }, [provider]);

  const pick = async (p: Provider) => {
    if (p === provider) return;
    try {
      await updateSettings({ ai: { provider: p } });
    } catch (e) {
      setError(`Couldn't switch to ${PROVIDERS[p].name}. ${errorMessage(e)} Try again.`);
    }
  };

  const test = async () => {
    const p = provider;
    const key = text.trim();
    setBusy('test');
    setError(null);
    try {
      if (key) await window.koto.keys.set(p, key);
      const status = await window.koto.keys.test(p);
      if (current.current !== p) return;
      // The key is stored either way; an empty field then shows the stored key's result.
      setText('');
      if (!status.ok) setError(status.error || `${PROVIDERS[p].name} didn't accept the key. Check that you copied all of it, then test again.`);
    } catch (e) {
      if (current.current === p) setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const next = async () => {
    const key = text.trim();
    if (!key) {
      onNext();
      return;
    }
    setBusy('next');
    setError(null);
    try {
      await window.koto.keys.set(provider, key);
      onNext();
    } catch (e) {
      setError(errorMessage(e));
      setBusy(null);
    }
  };

  const typed = text.trim() !== '';
  const works = !typed && !error && stored.configured && stored.ok === true;
  const rejected = !typed && !error && stored.configured && stored.ok === false ? stored.error || `${PROVIDERS[provider].name} didn't accept the saved key. Paste it again, then test it.` : null;
  const problem = error ?? rejected;

  return (
    <section className="step" aria-labelledby="h-ai">
      <div className="ob-body" data-xclip>
        <div className="ob-col">
          <h1 className="h1" id="h-ai" tabIndex={-1}>
            Choose your AI
          </h1>
          <p className="lede">Kotodama drafts with your own API key, so usage is billed by your provider. Pick the one you have a key for.</p>
          <div className="prov" role="radiogroup" aria-label="AI provider">
            {ORDER.map((p) => (
              <label className="choice" key={p}>
                <input type="radio" name="ob-prov" value={p} checked={provider === p} onChange={() => void pick(p)} />
                <span className="tick" aria-hidden="true">
                  <Icon name="check" />
                </span>
                <Icon name="cpu" className="pi" />
                <b>{PROVIDERS[p].name}</b>
                <span className="pm">{modelLabel(p, p === provider ? ai.writingModel : defaultModels(p).writing)}</span>
              </label>
            ))}
          </div>
          <div className="mt-24">
            <label className="lbl" htmlFor="ob-key">
              {KEY_LABEL[provider]}
            </label>
            <div className="keyrow">
              <input
                id="ob-key"
                className="input mono"
                type="password"
                value={text}
                placeholder={stored.configured ? `Saved key ending in ${stored.last4 ?? '…'}` : PROVIDERS[provider].keyHint}
                autoComplete="off"
                spellCheck={false}
                aria-describedby="ob-key-st ob-key-hint"
                onChange={(e) => {
                  setText(e.target.value);
                  setError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !busy) void test();
                }}
              />
              <button type="button" className="btn btn-s" aria-busy={busy === 'test' || undefined} disabled={!!busy || (!typed && !stored.configured)} onClick={test}>
                {busy === 'test' ? <Spinner /> : null}
                Test key
              </button>
            </div>
            <div id="ob-key-st" aria-live="polite">
              {works ? (
                <p className="okline mt-12">
                  <Icon name="checkc" />
                  Key works. Writing with {modelLabel(provider, ai.writingModel)}.
                </p>
              ) : problem ? (
                <p className="errline mt-12">
                  <Icon name="alert" />
                  {problem}
                </p>
              ) : null}
            </div>
            <p className="hint" id="ob-key-hint">
              Images are read with {modelLabel(provider, ai.readingModel)}. You can change both models later in Settings.
            </p>
          </div>
          <p className="fine mt-24">
            <Icon name="shield" />
            Stored with Windows protection (DPAPI) on this PC. Only post text and images you open are sent to your provider.
          </p>
        </div>
      </div>
      <footer className="ob-f">
        <BackButton onClick={onBack} />
        <span className="grow" />
        {!typed && !stored.configured ? <FooterNote>Add your key to continue</FooterNote> : null}
        <NextButton busy={busy === 'next'} disabled={busy === 'test' || (!typed && !stored.configured)} onClick={next} />
      </footer>
    </section>
  );
}
