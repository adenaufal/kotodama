// Settings > AI (settings.html): provider, API key, the anti-slop check, models
// and usage. A key goes to main and never comes back: the field shows the last
// four characters main reports.

import { useState } from 'react';
import { PROVIDERS, type ModelOption } from '@shared/models';
import type { AntiSlopLevel, KeyStatus, Provider } from '@shared/types';
import { Icon, type IconName } from '@/components/Icon';
import { Seg, Spinner } from '@/components/ui';
import { pushToast, reportError, useApp } from '@/lib/store';
import { save } from './common';

const ORDER: Provider[] = ['openai', 'gemini', 'claude'];

export const ABOUT: Record<Provider, { icon: IconName; blurb: string; company: string; keyLabel: string; console: string }> = {
  openai: { icon: 'cpu', blurb: 'GPT-5 and GPT-4.1 models', company: 'OpenAI', keyLabel: 'OpenAI API key', console: 'platform.openai.com' },
  gemini: { icon: 'globe', blurb: 'Gemini 2.5 Pro and Flash', company: 'Google', keyLabel: 'Gemini API key', console: 'aistudio.google.com' },
  claude: { icon: 'book', blurb: 'Sonnet, Opus and Haiku', company: 'Anthropic', keyLabel: 'Anthropic API key', console: 'console.anthropic.com' },
};

const ANTI_SLOP: { value: AntiSlopLevel; label: string }[] = [
  { value: 'off', label: 'Off' },
  { value: 'light', label: 'Light' },
  { value: 'strict', label: 'Strict' },
];

export function AiSection() {
  const ai = useApp((s) => s.settings.ai);
  const usage = useApp((s) => s.settings.usage);
  const info = PROVIDERS[ai.provider];
  // Main counts per calendar month (UTC); a count from an earlier month is stale.
  const requests = usage.month === new Date().toISOString().slice(0, 7) ? usage.requests : 0;

  return (
    <section className="col-text" aria-labelledby="h-ai">
      <h3 className="h1" id="h-ai">
        AI
      </h3>
      <p className="lede">Kotodama works with your own API key, so you pay your provider directly.</p>
      <div className="rows">
        <div className="row stack">
          <div className="rt">
            <b id="ai-prov">Provider</b>
            <span>Reads the posts you open and writes your drafts.</span>
          </div>
          <div className="prov" role="radiogroup" aria-labelledby="ai-prov">
            {ORDER.map((p) => (
              <label key={p} className="choice">
                <input type="radio" name="ai-provider" value={p} checked={ai.provider === p} onChange={() => save({ ai: { provider: p } })} />
                <span className="tick" aria-hidden="true">
                  <Icon name="check" />
                </span>
                <span className="pi" aria-hidden="true">
                  <Icon name={ABOUT[p].icon} />
                </span>
                <b>{PROVIDERS[p].name}</b>
                <small>{ABOUT[p].blurb}</small>
              </label>
            ))}
          </div>
        </div>

        <KeyRow key={ai.provider} provider={ai.provider} />

        <div className="row">
          <div className="rt">
            <b id="ai-slop">Anti-slop check</b>
            <span>
              Checks every draft for generic AI phrasing in English and Indonesian, such as em dashes, “game-changer”, “Great point!”, “di era digital” and “merupakan”, and rewrites the
              parts that sound generated. Light only fixes the obvious ones.
            </span>
          </div>
          <div className="rc">
            <Seg label="Anti-slop check" value={ai.antiSlop} options={ANTI_SLOP} onChange={(antiSlop) => save({ ai: { antiSlop } })} />
          </div>
        </div>

        <ModelRow id="ai-write" label="Writing model" lead="Writes your drafts." options={info.writing} value={ai.writingModel} onChange={(writingModel) => save({ ai: { writingModel } })} />
        <ModelRow
          id="ai-read"
          label="Reading model"
          lead="Reads posts and their images before drafting. A cheap, fast model is enough."
          options={info.reading}
          value={ai.readingModel}
          onChange={(readingModel) => save({ ai: { readingModel } })}
        />

        <div className="row">
          <div className="rt">
            <b>Usage</b>
            <span>Counted on this PC. {ABOUT[ai.provider].company} bills your account directly.</span>
          </div>
          <div className="rc">
            <p className="stat">
              Requests this month: <b className="tnum">{requests}</b>
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

function KeyRow({ provider }: { provider: Provider }) {
  const status = useApp((s) => s.keys[provider]);
  const about = ABOUT[provider];
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState<'save' | 'test' | 'remove' | null>(null);
  // The answer to this screen's last test. Demo runs don't send 'keys' events, so it can't come from the store alone.
  const [tested, setTested] = useState<KeyStatus | null>(null);
  const result = tested ?? status;
  const entering = editing || !status.configured;

  const test = async () => {
    setBusy('test');
    try {
      setTested(await window.koto.keys.test(provider));
    } catch (error) {
      reportError(error, "Couldn't test the key.");
    } finally {
      setBusy(null);
    }
  };

  const store = async () => {
    const key = value.trim();
    if (!key || busy) return;
    setBusy('save');
    try {
      await window.koto.keys.set(provider, key);
    } catch (error) {
      reportError(error, "Couldn't save the key.");
      setBusy(null);
      return;
    }
    setValue('');
    setEditing(false);
    setTested(null);
    await test();
  };

  const remove = async () => {
    setBusy('remove');
    try {
      await window.koto.keys.clear(provider);
      setTested(null);
      pushToast({ kind: 'info', text: `Removed your ${about.company} key from this PC.` });
    } catch (error) {
      reportError(error, "Couldn't remove the key.");
    } finally {
      setBusy(null);
    }
  };

  const cancel = () => {
    setEditing(false);
    setValue('');
  };

  const works = !entering && result.ok === true;
  const error = !entering && result.ok === false ? result.error : undefined;

  return (
    <div className="row stack">
      <div className="rt">
        <label htmlFor="ai-key">{about.keyLabel}</label>
        <span id="ai-key-d">From {about.console}. Kotodama only shows the last four characters.</span>
      </div>
      {/* Keyed apart so the field is a new input, and autoFocus runs, when Replace is pressed. */}
      {entering ? (
        <div className="keyline" key="enter">
          <input
            className="input mono"
            id="ai-key"
            type="password"
            value={value}
            autoComplete="off"
            spellCheck={false}
            autoFocus={editing}
            placeholder={PROVIDERS[provider].keyHint}
            aria-describedby="ai-key-d"
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void store();
              else if (e.key === 'Escape' && editing) {
                e.preventDefault();
                cancel();
              }
            }}
          />
          <button type="button" className="btn btn-p" disabled={!value.trim() || busy !== null} aria-busy={busy === 'save' || undefined} onClick={store}>
            Save key
          </button>
          {editing ? (
            <button type="button" className="btn btn-g" onClick={cancel}>
              Cancel
            </button>
          ) : null}
        </div>
      ) : (
        <div className="keyline" key="masked">
          <input className="input mono" id="ai-key" value={`••••••••••••${status.last4 ?? ''}`} readOnly aria-describedby={works ? 'ai-key-d ai-key-st' : 'ai-key-d'} />
          <button type="button" className="btn btn-s" aria-label="Replace API key" disabled={busy !== null} onClick={() => setEditing(true)}>
            Replace
          </button>
          <button type="button" className="btn btn-s" disabled={busy !== null} aria-busy={busy === 'test' || undefined} onClick={test}>
            {busy === 'test' ? <Spinner /> : null}
            {busy === 'test' ? 'Testing…' : 'Test key'}
          </button>
          <button type="button" className="btn btn-g" disabled={busy !== null} onClick={remove}>
            Remove
          </button>
          {works ? (
            <p className="okh" id="ai-key-st">
              <Icon name="checkc" />
              Key works
            </p>
          ) : null}
        </div>
      )}
      {error ? (
        <p className="keyerr" role="alert">
          <Icon name="alert" />
          <span>{error}</span>
        </p>
      ) : null}
      <p className="fine">
        <Icon name="shield" />
        <span>Stored with Windows protection (DPAPI) on this PC. Only the text and images of posts you open are sent to {about.company}.</span>
      </p>
    </div>
  );
}

function ModelRow({
  id,
  label,
  lead,
  options,
  value,
  onChange,
}: {
  id: string;
  label: string;
  lead: string;
  options: ModelOption[];
  value: string;
  onChange: (id: string) => void;
}) {
  // A model saved before the list changed stays selectable, so the select shows the truth.
  const list = options.some((m) => m.id === value) ? options : [...options, { id: value, label: value }];
  const picked = list.find((m) => m.id === value);
  const note = !picked?.note ? '' : picked.note === 'Default' ? ` ${picked.label} is the default.` : ` ${picked.label}: ${picked.note.charAt(0).toLowerCase()}${picked.note.slice(1)}.`;
  return (
    <div className="row">
      <div className="rt">
        <label htmlFor={id}>{label}</label>
        <span id={`${id}-d`}>
          {lead}
          {note}
        </span>
      </div>
      <div className="rc">
        <select className="input mono" id={id} aria-describedby={`${id}-d`} value={value} onChange={(e) => onChange(e.target.value)}>
          {list.map((m) => (
            <option key={m.id} value={m.id}>
              {m.id}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
