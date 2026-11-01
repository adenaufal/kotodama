// "Try it" (voices.html side panel): draft one sample reply with the voice as
// it is in the editor, saved or not, to a post from the queue or a sample.

import { useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { xLength } from '@shared/format';
import type { NewVoice, TrySampleResult } from '@shared/ipc';
import type { Author, DraftSlopReport } from '@shared/types';
import { Icon } from '@/components/Icon';
import { Avatar, Spinner } from '@/components/ui';
import { liveQueue, reportError, useApp } from '@/lib/store';
import { xLang } from '../sent/format';
import { listOf } from './VoiceForm';

interface Sample {
  key: string;
  label: string;
  author: Pick<Author, 'name' | 'handle' | 'avatar'>;
  text: string;
  lang?: string;
}

/** Two built-in posts, one English and one Indonesian, for when the queue is empty. */
const BUILT_IN: Sample[] = [
  {
    key: 'sample:en',
    label: 'Rara on AI reply tools',
    author: { name: 'Rara Prameswari', handle: 'rarabuilds' },
    text: "AI reply tools keep failing for one boring reason: they read the post, not the conversation. Here's what that looks like in the wild.",
    lang: 'en',
  },
  {
    key: 'sample:id',
    label: 'Fajar on raising prices',
    author: { name: 'Fajar Nugraha', handle: 'fajarnug' },
    text: 'Founder lokal: berapa lama sampai kalian berani naikin harga pertama kali?',
    lang: 'in',
  },
];

type Trial = { state: 'idle' } | { state: 'busy' } | { state: 'done'; result: TrySampleResult; voiceName: string };

export function TryIt({ form, ready }: { form: NewVoice; ready: boolean }) {
  const queue = useApp((s) => s.queue);
  const posts = useApp((s) => s.posts);
  const account = useApp((s) => s.session.account);
  const [picked, setPicked] = useState<string | null>(null);
  const [trial, setTrial] = useState<Trial>({ state: 'idle' });
  // Answers to an older request (another sample picked since) are dropped.
  const request = useRef(0);

  const fromQueue = useMemo<Sample[]>(
    () =>
      liveQueue(queue)
        .slice(0, 8)
        .flatMap((q) => {
          const p = posts[q.postId];
          if (!p) return [];
          const who = p.author.name || `@${p.author.handle}`;
          return [{ key: `post:${p.id}`, label: `${who.split(' ')[0]}: ${clip(p.text, 44)}`, author: p.author, text: p.text, lang: p.lang }];
        }),
    [queue, posts],
  );
  const builtIn = BUILT_IN.filter((b) => !fromQueue.some((q) => q.text === b.text));
  const sample = [...fromQueue, ...builtIn].find((s) => s.key === picked) ?? fromQueue[0] ?? builtIn[0];

  const draft = async () => {
    const id = ++request.current;
    setTrial({ state: 'busy' });
    try {
      const result = await window.koto.voices.trySample(form, sample.text);
      if (id === request.current) setTrial({ state: 'done', result, voiceName: form.name.trim() });
    } catch (error) {
      if (id !== request.current) return;
      setTrial({ state: 'idle' });
      reportError(error);
    }
  };

  const busy = trial.state === 'busy';
  return (
    <aside className="side" aria-labelledby="try-t">
      <div className="side-h">
        <h3 id="try-t">Try it</h3>
        <span>Not saved or posted</span>
      </div>
      <label className="lbl" htmlFor="try-post">
        Sample post
      </label>
      <select
        className="input"
        id="try-post"
        value={sample.key}
        onChange={(e) => {
          request.current++;
          setPicked(e.target.value);
          setTrial({ state: 'idle' });
        }}
      >
        {fromQueue.length ? (
          <optgroup label="From your queue">
            {fromQueue.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </optgroup>
        ) : null}
        <optgroup label="Samples">
          {builtIn.map((s) => (
            <option key={s.key} value={s.key}>
              {s.label}
            </option>
          ))}
        </optgroup>
      </select>
      <div className="tp">
        <Avatar who={sample.author} size="s" />
        <div>
          <p className="tp-h">
            <b>{sample.author.name}</b>
            <span>@{sample.author.handle}</span>
          </p>
          <p className="tp-t" lang={xLang(sample.lang)}>
            {sample.text}
          </p>
        </div>
      </div>
      <button type="button" className="btn btn-s" disabled={!ready || busy} aria-busy={busy || undefined} onClick={draft}>
        {busy ? <Spinner /> : <Icon name="spark" />}
        {busy ? 'Drafting a sample…' : 'Draft a sample'}
      </button>

      {trial.state === 'done' ? (
        <>
          <div className="sample">
            <p className="sample-h">
              <Avatar who={account ?? { name: 'You', handle: '' }} size="xs" me />
              You, in {trial.voiceName || 'this voice'}
            </p>
            <p className="sample-t">{marked(trial.result.text, trial.result.highlight)}</p>
            <p className="sample-f">
              <span className="n">{xLength(trial.result.text)}/280</span>
            </p>
          </div>
          <SlopNote slop={trial.result.slop} />
        </>
      ) : !ready ? (
        <p className="blank">
          <Icon name="msg" />
          <span>Pick a template or say who's talking, then draft a sample to hear the voice.</span>
        </p>
      ) : null}
    </aside>
  );
}

/** Kotodama's highlight on the part of the sample that shows the voice best. */
function marked(text: string, highlight: string | undefined): ReactNode {
  const at = highlight ? text.indexOf(highlight) : -1;
  if (!highlight || at < 0) return text;
  return (
    <>
      {text.slice(0, at)}
      <span className="mk" style={{ '--d': '120ms' } as CSSProperties}>
        {highlight}
      </span>
      {text.slice(at + highlight.length)}
    </>
  );
}

function SlopNote({ slop }: { slop: DraftSlopReport }) {
  if (!slop.fixed.length && !slop.remaining.length) return null;
  const labels = (marks: DraftSlopReport['fixed']) => listOf(marks.map((m) => m.label));
  return (
    <p className="note flow">
      <b>Anti-slop check</b>
      {slop.fixed.length ? `Removed ${labels(slop.fixed)}.` : null}
      {slop.fixed.length && slop.remaining.length ? ' ' : null}
      {slop.remaining.length ? `Still there: ${labels(slop.remaining)}.` : null}
    </p>
  );
}

function clip(text: string, max: number): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat;
}
