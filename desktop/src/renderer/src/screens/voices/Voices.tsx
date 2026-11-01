// Voices (SCREENS.md §5.4), ported from design/prototype/voices.html: the brand
// voices on the left, the editor and "Try it" on the right, and "Learn from my
// posts", which proposes a voice from the user's own profile.
//
// Deep links: #view=voices&section=<voice id> | new | learning, plus
// open=delete | import. navigate('voices', voiceId) selects a voice the same way.

import { useEffect, useRef, useState } from 'react';
import { VOICE_TEMPLATES, type VoiceTemplate } from '@shared/defaults';
import { plural } from '@shared/format';
import type { NewVoice, VoiceLearning } from '@shared/ipc';
import { PROVIDERS } from '@shared/models';
import type { Voice, VoiceProposal } from '@shared/types';
import { Icon } from '@/components/Icon';
import { Overlay } from '@/components/Overlay';
import { closeOverlay, navigate, openOverlay, pushToast, reportError, set, useApp } from '@/lib/store';
import { LearningItem, LearningPanel } from './Learning';
import { TryIt } from './TryIt';
import { EMPTY_VOICE, VoiceForm, snapshot } from './VoiceForm';
import './voices.css';

type Sel = { kind: 'voice'; id: string } | { kind: 'new' } | { kind: 'learning' };

interface Editor {
  sel: Sel;
  form: NewVoice;
  /** Snapshot of the form as loaded; any difference is an unsaved change. */
  base: string;
  /** The template picked for a new voice. */
  template: VoiceTemplate['key'] | null;
  /** A new voice that started as Kotodama's proposal ("Edit first"): no template picker. */
  fromProposal: boolean;
}

/** Unsaved work, kept while the user is on another view and given back on return. */
let kept: Editor | null = null;

const selId = (sel: Sel) => (sel.kind === 'voice' ? sel.id : null);
const sameSel = (a: Sel, b: Sel) => a.kind === b.kind && selId(a) === selId(b);
const isDirty = (e: Editor) => e.sel.kind !== 'learning' && snapshot(e.form) !== e.base;
const usedText = (uses: number) => (uses ? `Used ${plural(uses, 'time')}` : 'Not used yet');

function fallback(voices: Voice[]): Sel {
  const v = voices.find((x) => x.isDefault) ?? voices[0];
  return v ? { kind: 'voice', id: v.id } : { kind: 'new' };
}

function formOf(v: Voice): NewVoice {
  return {
    id: v.id,
    name: v.name,
    description: v.description,
    language: v.language,
    tone: { ...v.tone },
    leanOn: [...v.leanOn],
    neverSay: [...v.neverSay],
    examples: [...v.examples],
  };
}

function load(sel: Sel, voices: Voice[]): Editor {
  if (sel.kind === 'voice') {
    const v = voices.find((x) => x.id === sel.id);
    if (!v) return load(fallback(voices), voices);
    const form = formOf(v);
    return { sel, form, base: snapshot(form), template: null, fromProposal: false };
  }
  return { sel, form: structuredClone(EMPTY_VOICE), base: snapshot(EMPTY_VOICE), template: null, fromProposal: false };
}

function fromSection(section: string | null, voices: Voice[], learning: VoiceLearning): Sel | null {
  if (section === 'new') return { kind: 'new' };
  if (section === 'learning') return learning.state === 'idle' ? null : { kind: 'learning' };
  if (section && voices.some((v) => v.id === section)) return { kind: 'voice', id: section };
  return null;
}

export function Voices() {
  const voices = useApp((s) => s.voices);
  const learning = useApp((s) => s.learning);
  const section = useApp((s) => s.section);
  const linkVersion = useApp((s) => s.linkVersion);
  const provider = useApp((s) => s.settings.ai.provider);
  const learningActive = learning.state !== 'idle';

  const [ed, setEd] = useState<Editor>(() => {
    const id = kept && selId(kept.sel);
    if (kept && (!id || voices.some((v) => v.id === id))) return kept;
    return load(fromSection(section, voices, learning) ?? (learningActive ? { kind: 'learning' } : fallback(voices)), voices);
  });
  const [busy, setBusy] = useState<'save' | 'default' | 'delete' | 'accept' | null>(null);
  const dirty = isDirty(ed);
  const currentId = selId(ed.sel);
  const current = currentId ? voices.find((v) => v.id === currentId) : undefined;

  // Unsaved work outlives a trip to another view: handed back on mount, kept on unmount.
  const latest = useRef(ed);
  useEffect(() => {
    latest.current = ed;
  }, [ed]);
  useEffect(() => {
    kept = null;
    return () => {
      kept = isDirty(latest.current) ? latest.current : null;
    };
  }, []);

  // Voices change in main too (saved here, uses counted by Desk, removed). Follow
  // the saved copy unless the user has unsaved edits; leave a voice that's gone.
  useEffect(() => {
    setEd((e) => {
      const id = selId(e.sel);
      if (!id) return e;
      const v = voices.find((x) => x.id === id);
      if (!v) return load(fallback(voices), voices);
      const form = formOf(v);
      const base = snapshot(form);
      if (base === e.base) return e;
      return isDirty(e) ? { ...e, base } : { ...e, form, base };
    });
  }, [voices]);

  // Learning starts and ends in main. Show it when it starts, leave it when it ends.
  const wasLearning = useRef(learningActive);
  useEffect(() => {
    if (learningActive === wasLearning.current) return;
    wasLearning.current = learningActive;
    setEd((e) => {
      if (learningActive) return isDirty(e) ? e : load({ kind: 'learning' }, voices);
      return e.sel.kind === 'learning' ? load(fallback(voices), voices) : e;
    });
  }, [learningActive, voices]);

  /** Switch what the editor shows, asking first if that would drop unsaved changes. */
  const select = (sel: Sel) => {
    if (sameSel(sel, ed.sel)) return;
    if (dirty) openOverlay('voice-unsaved', sel);
    else setEd(load(sel, voices));
  };

  // navigate('voices', id) and #section deep links. Runs on navigation only, not on edits.
  useEffect(() => {
    const want = fromSection(section, voices, learning);
    if (want) select(want);
  }, [section, linkVersion]);

  const save = async () => {
    const form: NewVoice = { ...ed.form, name: ed.form.name.trim(), description: ed.form.description.trim() };
    if (!form.name) return;
    setBusy('save');
    try {
      const before = new Set(voices.map((v) => v.id));
      const next = await window.koto.voices.save(form);
      set({ voices: next });
      const saved = form.id ? next.find((v) => v.id === form.id) : next.find((v) => !before.has(v.id));
      setEd(load(saved ? { kind: 'voice', id: saved.id } : fallback(next), next));
      pushToast({ kind: 'ok', text: `Saved ${form.name}.` });
    } catch (error) {
      reportError(error, "Couldn't save the voice.");
    } finally {
      setBusy(null);
    }
  };

  const makeDefault = async (v: Voice) => {
    setBusy('default');
    try {
      set({ voices: await window.koto.voices.setDefault(v.id) });
      pushToast({ kind: 'ok', text: `${v.name} is now your default voice.` });
    } catch (error) {
      reportError(error, "Couldn't change the default voice.");
    } finally {
      setBusy(null);
    }
  };

  const remove = async (v: Voice) => {
    setBusy('delete');
    try {
      const next = await window.koto.voices.remove(v.id);
      set({ voices: next });
      setEd(load(fallback(next), next));
      closeOverlay();
      pushToast({ kind: 'info', text: `Deleted ${v.name}.` });
    } catch (error) {
      reportError(error, "Couldn't delete the voice.");
    } finally {
      setBusy(null);
    }
  };

  const pickTemplate = (t: VoiceTemplate) =>
    setEd((e) => {
      const v = structuredClone(t.voice);
      // A name the user typed stays; one that came from another template follows the new pick.
      const typed = e.form.name.trim() && !VOICE_TEMPLATES.some((x) => x.voice.name === e.form.name);
      return {
        ...e,
        template: t.key,
        form: { ...e.form, ...v, name: typed ? e.form.name : v.name, examples: v.examples.length ? v.examples : e.form.examples },
      };
    });

  const startLearning = async () => {
    try {
      await window.koto.voices.learn();
      navigate('deck');
    } catch (error) {
      reportError(error);
    }
  };

  const stopLearning = () => void window.koto.voices.stopLearning().catch((error) => reportError(error));

  const acceptProposal = async (p: VoiceProposal) => {
    const name = p.voice.name.trim() || 'From my posts';
    setBusy('accept');
    try {
      const before = new Set(voices.map((v) => v.id));
      const next = await window.koto.voices.save({ ...p.voice, name });
      set({ voices: next });
      const saved = next.find((v) => !before.has(v.id));
      setEd(load(saved ? { kind: 'voice', id: saved.id } : fallback(next), next));
      pushToast({ kind: 'ok', text: `Saved ${name}.` });
    } catch (error) {
      reportError(error, "Couldn't save the voice.");
      return;
    } finally {
      setBusy(null);
    }
    stopLearning();
  };

  const editProposal = (p: VoiceProposal) => {
    // The editor holds the proposal now, unsaved; learning can stop.
    setEd({ sel: { kind: 'new' }, form: { ...EMPTY_VOICE, ...structuredClone(p.voice) }, base: snapshot(EMPTY_VOICE), template: null, fromProposal: true });
    stopLearning();
  };

  const name = ed.form.name.trim();
  const editorKey = currentId ?? (ed.fromProposal ? 'proposal' : 'new');
  const canTry = !!(ed.form.description.trim() || ed.form.examples.length || ed.template);

  return (
    <div data-screen="voices">
      <section className="sheet vl" aria-label="Brand voices">
        <header className="sh">
          <h2>Brand voices</h2>
          <span className="ct">{voices.length}</span>
          <span className="grow" />
          <button type="button" className="btn btn-s btn-sm" onClick={() => select({ kind: 'new' })}>
            <Icon name="plus" />
            New voice
          </button>
        </header>

        <div className="list">
          {learningActive ? <LearningItem learning={learning} current={ed.sel.kind === 'learning'} onSelect={() => select({ kind: 'learning' })} /> : null}
          {ed.sel.kind === 'new' ? (
            <button type="button" className="item" aria-current="true">
              <span className="vn">
                <b>{name || 'Untitled voice'}</b>
              </span>
              <span className={ed.form.description.trim() ? 'vx' : 'vx none'}>{ed.form.description.trim() || 'No description yet'}</span>
              <span className="vu">Not saved yet</span>
            </button>
          ) : null}
          {voices.map((v) => (
            <button key={v.id} type="button" className="item" aria-current={v.id === currentId ? 'true' : undefined} onClick={() => select({ kind: 'voice', id: v.id })}>
              <span className="vn">
                <b>{v.name}</b>
                {v.isDefault ? <span className="chip">Default</span> : null}
              </span>
              <span className={v.description ? 'vx' : 'vx none'}>{v.description || 'No description yet'}</span>
              <span className="vu">{v.id === currentId && dirty ? 'Unsaved changes' : usedText(v.uses)}</span>
            </button>
          ))}
        </div>

        <footer className="vf">
          <button type="button" className="btn btn-g" onClick={() => (learningActive ? select({ kind: 'learning' }) : openOverlay('import'))}>
            <Icon name="spark" />
            Learn from my posts
          </button>
        </footer>
      </section>

      <section className="sheet ve" aria-label="Voice editor">
        {ed.sel.kind === 'learning' && learning.state !== 'idle' ? (
          <LearningPanel learning={learning} busy={busy === 'accept'} onAccept={acceptProposal} onEdit={editProposal} onDiscard={stopLearning} onRetry={startLearning} />
        ) : (
          <>
            <header className="sh">
              <h2>{name || 'Untitled voice'}</h2>
              {current ? (
                <>
                  <span className="src">{dirty ? 'Unsaved changes' : current.isDefault ? 'Default voice' : ''}</span>
                  <span className="grow" />
                  <button
                    type="button"
                    className="btn btn-g"
                    disabled={current.isDefault || busy !== null}
                    title={current.isDefault ? `${current.name} is already your default` : undefined}
                    onClick={() => makeDefault(current)}
                  >
                    Set as default
                  </button>
                  <button
                    type="button"
                    className="ib"
                    aria-label="Delete voice"
                    disabled={voices.length < 2}
                    title={voices.length < 2 ? 'Kotodama needs at least one voice' : undefined}
                    onClick={() => openOverlay('delete')}
                  >
                    <Icon name="trash" />
                  </button>
                </>
              ) : (
                <>
                  <span className="src">Not saved yet</span>
                  <span className="grow" />
                  <button type="button" className="btn btn-g" onClick={() => setEd(load(fallback(voices), voices))}>
                    Discard
                  </button>
                  {name ? null : (
                    <span className="need" id="v-need">
                      Add a name to save
                    </span>
                  )}
                </>
              )}
              <button
                type="button"
                className="btn btn-p"
                disabled={!name || busy !== null}
                aria-busy={busy === 'save' || undefined}
                aria-describedby={name ? undefined : 'v-need'}
                onClick={save}
              >
                Save voice
              </button>
            </header>
            <div className="scroll">
              <div className="ed">
                <VoiceForm
                  key={`form:${editorKey}`}
                  form={ed.form}
                  voiceId={current?.id}
                  onChange={(update) => setEd((e) => ({ ...e, form: update(e.form) }))}
                  template={ed.sel.kind === 'new' && !ed.fromProposal ? { value: ed.template, onPick: pickTemplate } : undefined}
                />
                <TryIt key={`try:${editorKey}`} form={ed.form} ready={canTry} />
              </div>
            </div>
          </>
        )}
      </section>

      {current ? <DeleteVoice voice={current} voices={voices} busy={busy === 'delete'} onDelete={remove} /> : null}
      <LearnExplainer providerName={PROVIDERS[provider].name} onStart={startLearning} />
      <UnsavedChanges name={current ? current.name : null} onDiscard={(sel) => setEd(load(sel, voices))} />
    </div>
  );
}

function DeleteVoice({ voice, voices, busy, onDelete }: { voice: Voice; voices: Voice[]; busy: boolean; onDelete: (v: Voice) => void }) {
  // Main hands the default to the first voice left.
  const heir = voice.isDefault ? voices.find((v) => v.id !== voice.id) : undefined;
  return (
    <Overlay id="delete">
      <div className="dialog confirm" role="alertdialog" aria-modal="true" aria-labelledby="vd-h">
        <div className="dlg-h">
          <h2 id="vd-h">Delete {voice.name}?</h2>
          <button type="button" className="ib" aria-label="Close" onClick={closeOverlay}>
            <Icon name="x" />
          </button>
        </div>
        <div className="dlg-b">
          <div className="vsum">
            <b>{voice.name}</b>
            {voice.description ? <span>{voice.description}</span> : null}
            <span className="m">{usedText(voice.uses)}</span>
          </div>
          <p className="dtxt mt-16">
            Replies you already sent with this voice stay in Sent, and nothing changes on X. The voice, its tone and its example replies are removed from this PC. This can't be
            undone.{heir ? ` ${heir.name} becomes your default voice.` : ''}
          </p>
        </div>
        <div className="dlg-f">
          <button type="button" className="btn btn-s" data-autofocus onClick={closeOverlay}>
            Cancel
          </button>
          <button type="button" className="btn btn-d" disabled={busy} aria-busy={busy || undefined} onClick={() => onDelete(voice)}>
            Delete voice
          </button>
        </div>
      </div>
    </Overlay>
  );
}

function LearnExplainer({ providerName, onStart }: { providerName: string; onStart: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const start = async () => {
    setBusy(true);
    await onStart();
    setBusy(false);
  };
  return (
    <Overlay id="import">
      <div className="dialog learn" role="dialog" aria-modal="true" aria-labelledby="vl-h">
        <div className="dlg-h">
          <h2 id="vl-h">Learn from my posts</h2>
          <button type="button" className="ib" aria-label="Close" onClick={closeOverlay}>
            <Icon name="x" />
          </button>
        </div>
        <div className="dlg-b">
          <p className="dtxt">Kotodama can propose a voice from what you've already posted on X. It works from your own profile, in a page you open.</p>
          <ul className="steps">
            <li>
              <span className="g" aria-hidden="true">
                <Icon name="user" />
              </span>
              <div>
                <b>Kotodama reads your posts only while your profile is open in Deck.</b>
                <span>Open the Replies tab and scroll back as far as you like. It reads what X shows you there, and never scrolls or browses by itself.</span>
              </div>
            </li>
            <li>
              <span className="g" aria-hidden="true">
                <Icon name="spark" />
              </span>
              <div>
                <b>You get a proposed voice to accept, edit or discard.</b>
                <span>Nothing is saved until you choose. Your other voices stay as they are.</span>
              </div>
            </li>
            <li>
              <span className="g" aria-hidden="true">
                <Icon name="shield" />
              </span>
              <div>
                <b>Nothing leaves your PC except text sent to your AI provider.</b>
                <span>The posts go to {providerName} with your own API key, to write the proposal.</span>
              </div>
            </li>
          </ul>
        </div>
        <div className="dlg-f">
          <button type="button" className="btn btn-s" onClick={closeOverlay}>
            Cancel
          </button>
          <button type="button" className="btn btn-p" disabled={busy} aria-busy={busy || undefined} onClick={start}>
            <Icon name="user" />
            Open my profile in Deck
          </button>
        </div>
      </div>
    </Overlay>
  );
}

function UnsavedChanges({ name, onDiscard }: { name: string | null; onDiscard: (sel: Sel) => void }) {
  const pending = useApp((s) => (s.overlay?.id === 'voice-unsaved' ? (s.overlay.data as Sel | undefined) : undefined));
  return (
    <Overlay id="voice-unsaved">
      <div className="dialog confirm" role="alertdialog" aria-modal="true" aria-labelledby="vu-h" aria-describedby="vu-d">
        <div className="dlg-h">
          <h2 id="vu-h">{name ? `Discard changes to ${name}?` : 'Discard this new voice?'}</h2>
        </div>
        <div className="dlg-b">
          <p className="dtxt" id="vu-d">
            {name ? "You've changed this voice without saving." : "This voice isn't saved yet."} If you switch now, those changes are lost.
          </p>
        </div>
        <div className="dlg-f">
          <button type="button" className="btn btn-s" data-autofocus onClick={closeOverlay}>
            Keep editing
          </button>
          <button
            type="button"
            className="btn btn-d"
            onClick={() => {
              if (pending) onDiscard(pending);
              closeOverlay();
            }}
          >
            Discard changes
          </button>
        </div>
      </div>
    </Overlay>
  );
}
