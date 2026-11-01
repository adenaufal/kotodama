// The ask bar under the conversation: what the user wants to say, tone,
// length and voice, and "Draft replies". The law line says who posts.

import type { MouseEvent } from 'react';
import type { Length, Tone } from '@shared/types';
import { Icon } from '@/components/Icon';
import { Seg } from '@/components/ui';
import { DEFAULT_ASK, draftNow, openOverlay, setAsk, useApp } from '@/lib/store';
import type { KeyIssue } from './model';

const TONES: { value: Tone; label: string }[] = [
  { value: 'formal', label: 'Formal' },
  { value: 'casual', label: 'Casual' },
  { value: 'humor', label: 'Humor' },
  { value: 'pro', label: 'Pro' },
];

const LENGTHS: { value: Length; label: string }[] = [
  { value: 'short', label: 'Short' },
  { value: 'medium', label: 'Medium' },
  { value: 'long', label: 'Long' },
];

const BLOCKED_TITLE: Record<Exclude<KeyIssue, null>, string> = {
  missing: 'Add an AI key in Settings first',
  rejected: 'Paused until your AI key works',
};

/** Where the voice picker opens: above the voice button, right edges lined up (px from the window's edges). */
export interface VoiceAnchor {
  right: number;
  bottom: number;
}

export function AskBar({ postId, drafting, blocked }: { postId: string; drafting: boolean; blocked: KeyIssue }) {
  const ask = useApp((s) => s.asks[postId]) ?? DEFAULT_ASK;
  const voices = useApp((s) => s.voices);
  const pickerOpen = useApp((s) => s.overlay?.id === 'voice');
  const voice = voices.find((v) => v.id === ask.voiceId) ?? voices.find((v) => v.isDefault) ?? voices[0];

  const openVoices = (e: MouseEvent<HTMLButtonElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const win = e.currentTarget.closest('.win')?.getBoundingClientRect();
    const at: VoiceAnchor | undefined = win && { right: win.right - r.right, bottom: win.bottom - r.top + 6 };
    openOverlay('voice', at);
  };

  return (
    <div className="ask">
      <div className="ask-row">
        <div className="field">
          <label htmlFor="intent">What do you want to say?</label>
          <textarea
            id="intent"
            rows={2}
            lang="id"
            value={ask.intent}
            placeholder="e.g. setuju, ceritain pengalaman kita. santai, jangan jualan"
            onChange={(e) => setAsk(postId, { intent: e.target.value })}
          />
        </div>
        {drafting ? (
          <button type="button" className="btn btn-p btn-tall" aria-busy="true" disabled>
            <span className="spin" aria-hidden="true" />
            Drafting…
          </button>
        ) : blocked ? (
          <button type="button" className="btn btn-p btn-tall" disabled title={BLOCKED_TITLE[blocked]}>
            <Icon name="spark" />
            Draft replies
          </button>
        ) : (
          <button type="button" className="btn btn-p btn-tall" onClick={() => void draftNow(postId)}>
            <Icon name="spark" />
            Draft replies<span className="kbd">Ctrl ↵</span>
          </button>
        )}
      </div>
      <div className="ctrl">
        <Seg label="Tone" options={TONES} value={ask.tone} onChange={(tone) => setAsk(postId, { tone })} />
        <Seg label="Length" options={LENGTHS} value={ask.length} onChange={(length) => setAsk(postId, { length })} />
        <button
          type="button"
          className="voice"
          aria-label={`Brand voice: ${voice?.name ?? 'none yet'}`}
          aria-haspopup="menu"
          aria-expanded={pickerOpen}
          onClick={openVoices}
        >
          <Icon name="mic" />
          {voice?.name ?? 'No voice yet'}
          <Icon name="down" />
        </button>
      </div>
      <p className="law">
        <Icon name="shield" />
        Kotodama never posts. Insert opens X's reply box with this text, and you press Post.
      </p>
    </div>
  );
}
