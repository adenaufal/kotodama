// "Learn from my posts" (voices.html, state "learning"): Kotodama reads the
// user's own profile while it is open in Deck, then proposes a voice to accept,
// edit or discard. The state lives in main and arrives as useApp().learning.

import { Fragment } from 'react';
import { LANGUAGE_LABELS, TONE_LABELS } from '@shared/defaults';
import { plural, xLength } from '@shared/format';
import type { VoiceLearning } from '@shared/ipc';
import type { VoiceProposal } from '@shared/types';
import { Icon, type IconName } from '@/components/Icon';
import { navigate } from '@/lib/store';
import { Phrase, TONE_KEYS } from './VoiceForm';

type Active = Exclude<VoiceLearning, { state: 'idle' }>;

export function LearningItem({ learning, current, onSelect }: { learning: Active; current: boolean; onSelect: () => void }) {
  const line: Record<Active['state'], string> = {
    waiting: 'Waiting for your profile in Deck',
    reading: learning.state === 'reading' ? `Read ${plural(learning.count, 'post')} so far` : '',
    proposed: learning.state === 'proposed' ? learning.proposal.summary : '',
    failed: "Couldn't propose a voice",
  };
  const chip = learning.state === 'proposed' ? 'Proposed' : learning.state === 'reading' ? 'Reading' : null;
  return (
    <button type="button" className="item" aria-current={current ? 'true' : undefined} onClick={onSelect}>
      <span className="vn">
        <b>From my posts</b>
        {chip ? <span className="chip kd">{chip}</span> : null}
      </span>
      <span className={learning.state === 'proposed' ? 'vx' : 'vx none'}>{line[learning.state]}</span>
      <span className="vu">Not saved yet</span>
    </button>
  );
}

export function LearningPanel({
  learning,
  busy,
  onAccept,
  onEdit,
  onDiscard,
  onRetry,
}: {
  learning: Active;
  busy: boolean;
  onAccept: (proposal: VoiceProposal) => void;
  onEdit: (proposal: VoiceProposal) => void;
  onDiscard: () => void;
  onRetry: () => void;
}) {
  if (learning.state === 'proposed') {
    return <Proposal proposal={learning.proposal} busy={busy} onAccept={onAccept} onEdit={onEdit} onDiscard={onDiscard} />;
  }

  const view: Record<Exclude<Active['state'], 'proposed'>, { src: string; icon: IconName; title: string; text: string }> = {
    waiting: {
      src: 'Waiting for your profile',
      icon: 'user',
      title: 'Open your profile in Deck',
      text: 'Kotodama reads your posts while your profile is open there. Scroll through your Replies tab to give it more to read. It never scrolls by itself.',
    },
    reading: {
      src: 'Reading your posts',
      icon: 'spark',
      title: 'Reading your posts',
      text: `${learning.state === 'reading' ? plural(learning.count, 'post') : ''} read so far. Kotodama proposes a voice when it has enough to go on.`,
    },
    failed: {
      src: "Couldn't propose a voice",
      icon: 'alert',
      title: "Couldn't propose a voice",
      text: learning.state === 'failed' ? learning.error : '',
    },
  };
  const v = view[learning.state];
  const failed = learning.state === 'failed';

  return (
    <>
      <header className="sh">
        <h2>From my posts</h2>
        <span className="src">{v.src}</span>
        <span className="grow" />
        <button type="button" className="btn btn-g" onClick={onDiscard}>
          {failed ? 'Discard' : 'Stop'}
        </button>
      </header>
      <div className="body center">
        <div className="empty" role={failed ? 'alert' : 'status'}>
          <span className={learning.state === 'reading' ? 'glyph kd' : 'glyph'}>
            <Icon name={v.icon} />
          </span>
          <h3>{v.title}</h3>
          <p>{v.text}</p>
          <div className="acts">
            {failed ? (
              <button type="button" className="btn btn-p" onClick={onRetry}>
                <Icon name="retry" />
                Try again
              </button>
            ) : (
              <button type="button" className={learning.state === 'waiting' ? 'btn btn-p' : 'btn btn-s'} onClick={() => navigate('deck')}>
                <Icon name="cols" />
                Open Deck
              </button>
            )}
          </div>
        </div>
      </div>
    </>
  );
}

function Proposal({
  proposal,
  busy,
  onAccept,
  onEdit,
  onDiscard,
}: {
  proposal: VoiceProposal;
  busy: boolean;
  onAccept: (proposal: VoiceProposal) => void;
  onEdit: (proposal: VoiceProposal) => void;
  onDiscard: () => void;
}) {
  const v = proposal.voice;
  const phrases = (list: string[]) =>
    list.length ? (
      <div className="chips mt-12">
        {list.map((p) => (
          <span key={p} className="chip">
            <Phrase value={p} />
          </span>
        ))}
      </div>
    ) : (
      <p className="fs-d">None</p>
    );

  return (
    <>
      <header className="sh">
        <h2>From my posts</h2>
        <span className="src">Proposed, not saved yet</span>
        <span className="grow" />
        <button type="button" className="btn btn-g" onClick={onDiscard}>
          Discard
        </button>
        <button type="button" className="btn btn-s" onClick={() => onEdit(proposal)}>
          <Icon name="edit" />
          Edit first
        </button>
        <button type="button" className="btn btn-p" disabled={busy} aria-busy={busy || undefined} onClick={() => onAccept(proposal)}>
          <Icon name="check" />
          Accept as new voice
        </button>
      </header>
      <div className="scroll">
        <div className="ed">
          <div className="form">
            <section className="fs">
              <p className="kd-line">
                <Icon name="spark" />
                Read {proposal.basedOn} of your recent posts on your profile
              </p>
              <h3 className="h1 mt-12">{proposal.summary}</h3>
            </section>
            <section className="fs">
              <h3 className="fs-t">Proposed tone</h3>
              <p className="fs-d">Read-only here. Choose Edit first to change it.</p>
              <dl className="tone">
                {TONE_KEYS.map((k) => (
                  <Fragment key={k}>
                    <dt>{TONE_LABELS[k]}</dt>
                    <dd className="bar" aria-hidden="true">
                      <i style={{ width: `${v.tone[k]}%` }} />
                    </dd>
                    <dd className="v">{v.tone[k]}</dd>
                  </Fragment>
                ))}
              </dl>
            </section>
            <section className="fs">
              <h3 className="fs-t">Who's talking</h3>
              <p className="prop">{v.description}</p>
            </section>
            <section className="fs">
              <h3 className="fs-t">Language</h3>
              {phrases([LANGUAGE_LABELS[v.language]])}
            </section>
            <section className="fs">
              <h3 className="fs-t">Lean on</h3>
              {phrases(v.leanOn)}
            </section>
            <section className="fs">
              <h3 className="fs-t">Never say</h3>
              {phrases(v.neverSay)}
            </section>
          </div>

          <aside className="side" aria-labelledby="ev-t">
            <div className="side-h">
              <h3 id="ev-t">From your posts</h3>
              <span>
                {v.examples.length} of {proposal.basedOn}
              </span>
            </div>
            {v.examples.length ? (
              <ul className="ev">
                {v.examples.map((x) => (
                  <li key={x}>
                    <p className="q">{x}</p>
                    <p className="m">{plural(xLength(x), 'character')}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="blank">
                <Icon name="quote" />
                <span>The proposal came without example replies. Add a few of yours after you accept it.</span>
              </p>
            )}
          </aside>
        </div>
      </div>
    </>
  );
}
