// The voice editor's form (voices.html): the template picker for a new voice,
// then name, who's talking, language, tone, phrases and example replies.

import { Fragment, useEffect, useState } from 'react';
import { LANGUAGE_LABELS, TONE_LABELS, VOICE_TEMPLATES, type VoiceTemplate } from '@shared/defaults';
import { plural, xLength } from '@shared/format';
import type { NewVoice } from '@shared/ipc';
import type { SlopMark, ToneSliders, VoiceLanguage } from '@shared/types';
import { Icon, type IconName } from '@/components/Icon';
import { Chip, ChipInput, Range, Seg } from '@/components/ui';

export const TONE_KEYS = Object.keys(TONE_LABELS) as (keyof ToneSliders)[];
const LANGUAGES = Object.keys(LANGUAGE_LABELS) as VoiceLanguage[];
const MAX_EXAMPLES = 5;

export const EMPTY_VOICE: NewVoice = {
  name: '',
  description: '',
  language: 'match',
  tone: { formality: 50, humor: 50, technical: 50, empathy: 50, energy: 50, authenticity: 50 },
  leanOn: [],
  neverSay: [],
  examples: [],
};

// A key list makes JSON.stringify list fields in one order, however the form was built.
const SNAPSHOT_KEYS = ['id', 'name', 'description', 'language', 'tone', ...TONE_KEYS, 'leanOn', 'neverSay', 'examples'];

/** The form as a string, to tell unsaved changes apart from what was loaded. */
export function snapshot(form: NewVoice): string {
  return JSON.stringify(form, SNAPSHOT_KEYS);
}

/** "a", "a and b", "a, b and c". */
export function listOf(items: string[]): string {
  return items.length < 2 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

const LANGUAGE_HINTS: Record<VoiceLanguage, string> = {
  match: 'Answers in the language of the post. A mixed post gets a mixed reply.',
  en: 'Always answers in English, whatever language the post is in.',
  id: 'Always answers in Indonesian, whatever language the post is in.',
  mixed: 'Mixes Indonesian and English in one reply, the way your timeline does.',
};

const TEMPLATE_BLURBS: Partial<Record<VoiceTemplate['key'], string>> = {
  builder: 'Short, dry, specific. Shares what worked.',
  friendly: 'Warm and clear. Explains the why, skips the jargon.',
  formal: 'Polite, complete sentences, no slang.',
};

/** "Never say" entries that switch on an anti-slop rule instead of matching a phrase. */
const SPECIAL: Record<string, { label: string; icon?: IconName; glyph?: string }> = {
  emoji: { label: 'Emoji', icon: 'smile' },
  hashtags: { label: 'Hashtags', icon: 'hash' },
  'em dash': { label: 'Em dash', glyph: '—' },
};

const special = (value: string) => SPECIAL[value.trim().toLowerCase()];

/** Spellings of the special entries become the exact words the anti-slop check reads. */
function normalizePhrase(raw: string): string {
  const text = raw.trim();
  const key = text.toLowerCase().replace(/[-_]/g, ' ').replace(/\s+/g, ' ');
  if (key === 'emoji' || key === 'emojis') return 'emoji';
  if (key === 'hashtag' || key === 'hashtags' || key === '#') return 'hashtags';
  if (key === 'em dash' || key === 'emdash' || key === 'em dashes' || text === '—') return 'em dash';
  return text;
}

/** A phrase chip's content: special entries get an icon and a readable name. */
export function Phrase({ value }: { value: string }) {
  const s = special(value);
  if (!s) return <>{value}</>;
  return (
    <>
      {s.icon ? (
        <Icon name={s.icon} />
      ) : (
        <span className="gl" aria-hidden="true">
          {s.glyph}
        </span>
      )}
      {s.label}
    </>
  );
}

export function VoiceForm({
  form,
  voiceId,
  onChange,
  template,
}: {
  form: NewVoice;
  /** The saved voice, so the anti-slop check uses its "Never say" list. */
  voiceId?: string;
  onChange: (update: (form: NewVoice) => NewVoice) => void;
  /** New voices only: the template picker. */
  template?: { value: VoiceTemplate['key'] | null; onPick: (t: VoiceTemplate) => void };
}) {
  const patch = (p: Partial<NewVoice>) => onChange((f) => ({ ...f, ...p }));
  const isNew = !form.id;

  return (
    <div className="form">
      {template ? (
        <section className="fs">
          <h3 className="fs-t" id="v-tpl">
            Start from a template
          </h3>
          <p className="fs-d">Fills in everything below. You can change any of it.</p>
          <div className="tpl mt-12" role="radiogroup" aria-labelledby="v-tpl">
            {VOICE_TEMPLATES.map((t) => (
              <label key={t.key} className="choice">
                <input type="radio" name="voice-template" checked={template.value === t.key} onChange={() => template.onPick(t)} />
                <span className="tick" aria-hidden="true">
                  <Icon name="check" />
                </span>
                <b>{t.label}</b>
                <span>{TEMPLATE_BLURBS[t.key] ?? t.sample}</span>
              </label>
            ))}
          </div>
        </section>
      ) : null}

      <section className="fs">
        <label className="fs-t" htmlFor="v-name">
          Name
        </label>
        <input
          className="input mt-8"
          id="v-name"
          value={form.name}
          maxLength={60}
          placeholder={isNew ? 'e.g. Launch week' : undefined}
          onChange={(e) => patch({ name: e.target.value })}
        />
      </section>

      <section className="fs">
        <label className="fs-t" htmlFor="v-who">
          Who's talking
        </label>
        <p className="fs-d" id="v-who-d">
          Kotodama reads this before every draft. Write it the way you'd brief a friend.
        </p>
        <textarea
          className="input who mt-12"
          id="v-who"
          rows={2}
          aria-describedby="v-who-d"
          value={form.description}
          placeholder={isNew ? 'e.g. Product lead at a Jakarta startup. Polite, short, no jargon.' : undefined}
          onChange={(e) => patch({ description: e.target.value })}
        />
      </section>

      <section className="fs">
        <h3 className="fs-t">Language</h3>
        <div className="mt-12">
          <Seg label="Language" value={form.language} options={LANGUAGES.map((l) => ({ value: l, label: LANGUAGE_LABELS[l] }))} onChange={(language) => patch({ language })} />
        </div>
        <p className="hint">{LANGUAGE_HINTS[form.language]}</p>
      </section>

      <section className="fs">
        <h3 className="fs-t">Tone</h3>
        <p className="fs-d">How each draft leans, from 0 to 100. Your example replies count for more.</p>
        <div className="tone mt-12">
          {TONE_KEYS.map((k) => (
            <Fragment key={k}>
              <span className="tl" aria-hidden="true">
                {TONE_LABELS[k]}
              </span>
              <Range label={TONE_LABELS[k]} value={form.tone[k]} onChange={(v) => onChange((f) => ({ ...f, tone: { ...f.tone, [k]: v } }))} />
              <output aria-hidden="true">{form.tone[k]}</output>
            </Fragment>
          ))}
        </div>
      </section>

      <section className="fs">
        <h3 className="fs-t">Lean on</h3>
        <p className="fs-d">Phrases that sound like you. Used now and then, not in every reply.</p>
        <div className="mt-12">
          <ChipInput values={form.leanOn} onChange={(leanOn) => patch({ leanOn })} addLabel="Add phrase" />
        </div>
      </section>

      <section className="fs">
        <h3 className="fs-t">Never say</h3>
        <p className="fs-d">Kotodama rewrites any draft that uses one of these.</p>
        <NeverSay values={form.neverSay} onChange={(neverSay) => patch({ neverSay })} />
        <p className="hint">Kotodama's anti-slop check also catches these. Add emoji, hashtags or em dash to switch those checks on.</p>
      </section>

      <Examples examples={form.examples} voiceId={voiceId} onChange={(examples) => patch({ examples })} />
    </div>
  );
}

/** ChipInput's behaviour, with special entries shown by name and stored in the check's words. */
function NeverSay({ values, onChange }: { values: string[]; onChange: (values: string[]) => void }) {
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState('');
  const commit = () => {
    const v = normalizePhrase(text);
    if (v && !values.some((x) => x.toLowerCase() === v.toLowerCase())) onChange([...values, v]);
    setText('');
    setAdding(false);
  };
  return (
    <div className="chips mt-12">
      {values.map((v) => (
        <Chip key={v} onRemove={() => onChange(values.filter((x) => x !== v))} removeLabel={`Remove ${special(v)?.label ?? v}`}>
          <Phrase value={v} />
        </Chip>
      ))}
      {adding ? (
        <input
          className="chip-in"
          autoFocus
          value={text}
          aria-label="Add a phrase to never say"
          onChange={(e) => setText(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commit();
            if (e.key === 'Escape') {
              e.stopPropagation();
              setText('');
              setAdding(false);
            }
          }}
        />
      ) : (
        <button type="button" className="chip add" onClick={() => setAdding(true)}>
          <Icon name="plus" />
          Add phrase
        </button>
      )}
    </div>
  );
}

function Examples({ examples, voiceId, onChange }: { examples: string[]; voiceId?: string; onChange: (examples: string[]) => void }) {
  // Which example is open for editing: its index, 'new' for one being added, or none.
  const [editing, setEditing] = useState<number | 'new' | null>(null);
  const [text, setText] = useState('');
  const flags = useSlopFlags(examples, voiceId);
  const full = examples.length >= MAX_EXAMPLES;

  const open = (at: number | 'new') => {
    setEditing(at);
    setText(at === 'new' ? '' : examples[at]);
  };
  const close = () => {
    setEditing(null);
    setText('');
  };
  const commit = () => {
    const v = text.trim();
    if (v && editing === 'new') onChange([...examples, v]);
    else if (v && editing !== null) onChange(examples.map((x, i) => (i === editing ? v : x)));
    close();
  };

  const editor = (
    <li className="exe">
      <textarea
        className="input"
        rows={3}
        autoFocus
        value={text}
        aria-label={editing === 'new' ? 'New example reply' : `Example ${Number(editing) + 1}`}
        placeholder="Paste a reply you wrote on X"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && e.ctrlKey) {
            e.preventDefault();
            commit();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            close();
          }
        }}
      />
      <div className="exe-f">
        <span className="n">{xLength(text)}/280</span>
        <button type="button" className="btn btn-g btn-sm" onClick={close}>
          Cancel
        </button>
        <button type="button" className="btn btn-s btn-sm" disabled={!text.trim()} onClick={commit}>
          {editing === 'new' ? 'Add example' : 'Save example'}
        </button>
      </div>
    </li>
  );

  return (
    <section className="fs">
      <div className="fs-row">
        <div>
          <h3 className="fs-t">Example replies</h3>
          <p className="fs-d">Replies you wrote. They teach this voice more than the sliders do.</p>
        </div>
        <button type="button" className="btn btn-s btn-sm" disabled={full || editing !== null} onClick={() => open('new')}>
          <Icon name="plus" />
          Add example
        </button>
      </div>
      {examples.length || editing !== null ? (
        <ul className="exs mt-12">
          {examples.map((x, i) =>
            editing === i ? (
              <Fragment key={i}>{editor}</Fragment>
            ) : (
              <li key={i} className="exq">
                <Icon name="quote" />
                <div>
                  <blockquote>{x}</blockquote>
                  <p className="m">{plural(xLength(x), 'character')}</p>
                  {flags[x]?.length ? <p className="rs">Anti-slop check flags {listOf(flags[x].map((m) => m.label))}</p> : null}
                </div>
                <div className="exa">
                  <button type="button" className="ib ib-sm" aria-label={`Edit example ${i + 1}`} disabled={editing !== null} onClick={() => open(i)}>
                    <Icon name="edit" />
                  </button>
                  <button type="button" className="ib ib-sm" aria-label={`Delete example ${i + 1}`} disabled={editing !== null} onClick={() => onChange(examples.filter((_, j) => j !== i))}>
                    <Icon name="trash" />
                  </button>
                </div>
              </li>
            ),
          )}
          {editing === 'new' ? editor : null}
        </ul>
      ) : (
        <p className="blank mt-12">
          <Icon name="quote" />
          <span>Paste two or three replies you wrote on X. Real examples teach a voice more than any slider.</span>
        </p>
      )}
      {full ? <p className="hint">Five examples is the most a voice keeps. Remove one to add another.</p> : null}
    </section>
  );
}

/** What the anti-slop check finds in each example, by example text. */
function useSlopFlags(examples: string[], voiceId?: string): Record<string, SlopMark[]> {
  const [flags, setFlags] = useState<Record<string, SlopMark[]>>({});
  useEffect(() => {
    let live = true;
    Promise.all(examples.map(async (x) => [x, await window.koto.slop.check(x, voiceId)] as const))
      .then((pairs) => {
        if (live) setFlags(Object.fromEntries(pairs));
      })
      // The flags are a hint next to each example; without them the form still works.
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [examples, voiceId]);
  return flags;
}
