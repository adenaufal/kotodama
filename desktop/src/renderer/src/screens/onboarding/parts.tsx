// Pieces every onboarding step shares: its footer buttons and a failed call's
// message line.

import type { ReactNode } from 'react';
import { Icon } from '@/components/Icon';
import { Spinner } from '@/components/ui';

export type Step = 'welcome' | 'x' | 'ai' | 'voice' | 'sources' | 'done';

export interface StepNav {
  onBack: () => void;
  onNext: () => void;
}

export function BackButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="btn btn-g btn-lg back" onClick={onClick}>
      <Icon name="left" />
      Back
    </button>
  );
}

export function NextButton({ onClick, busy, disabled, children = 'Continue' }: { onClick?: () => void; busy?: boolean; disabled?: boolean; children?: ReactNode }) {
  return (
    <button type="button" className="btn btn-p btn-lg" aria-busy={busy || undefined} disabled={disabled || busy} onClick={onClick}>
      {busy ? <Spinner /> : null}
      {children}
    </button>
  );
}

/** Footer meta line; an error wraps instead of truncating. */
export function FooterNote({ error, children }: { error?: string | null; children?: ReactNode }) {
  if (error) {
    return (
      <span className="fmeta err" role="alert">
        {error}
      </span>
    );
  }
  return children ? <span className="fmeta">{children}</span> : null;
}
