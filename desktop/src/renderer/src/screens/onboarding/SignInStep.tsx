// Step 2: sign in to X on X's own page, in the 'login' native view. Shows the
// signed-in variant (x-done) once the session is signed in, and right away if
// it already is.

import { useEffect, useState } from 'react';
import { Icon } from '@/components/Icon';
import { Avatar, Spinner } from '@/components/ui';
import { XSlot } from '@/components/XSlot';
import { errorMessage, useApp } from '@/lib/store';
import type { XAccount } from '@shared/types';
import { BackButton, FooterNote, NextButton, type StepNav } from './parts';

export function SignInStep({ onBack, onNext }: StepNav) {
  const session = useApp((s) => s.session);
  if (session.status === 'signed-in') return <SignedIn account={session.account} onBack={onBack} onNext={onNext} />;
  return <SignIn onBack={onBack} />;
}

function SignIn({ onBack }: { onBack: () => void }) {
  const view = useApp((s) => s.views.find((v) => v.id === 'login'));
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState<string | null>(null);

  // Entering the step (or trying again) loads X's sign-in page into the view.
  useEffect(() => {
    let alive = true;
    window.koto.x.startLogin().catch((e: unknown) => {
      if (alive) setError(errorMessage(e));
    });
    return () => {
      alive = false;
    };
  }, [attempt]);

  const failed = error ?? (view?.state === 'error' ? (view.error ?? '') : null);
  const retry = () => {
    setError(null);
    setAttempt((n) => n + 1);
  };

  return (
    <section className="step" aria-labelledby="h-x">
      <div className="ob-body" data-xclip>
        <div className="ob-col">
          <h1 className="h1" id="h-x" tabIndex={-1}>
            Sign in to X
          </h1>
          <p className="lede">This is X's own sign-in page. Kotodama keeps the session on this PC.</p>
          <div className="xs">
            <div>
              <p className="xnote">
                <span className="tag-x">x.com</span>X's page, running inside Kotodama
              </p>
              <div className="xlogin">
                <XSlot id="login" className="xl-slot">
                  {view?.state === 'live' ? null : (
                    <div className="xwait" role="status">
                      <Spinner />
                      Opening X's sign-in page…
                    </div>
                  )}
                </XSlot>
              </div>
              {failed !== null ? (
                <p className="errline mt-12" role="alert">
                  <Icon name="alert" />
                  <span>
                    X's sign-in page didn't load.{failed ? ` ${failed}` : ''} Check your connection, then{' '}
                    <button type="button" className="link" onClick={retry}>
                      try again
                    </button>
                    .
                  </span>
                </p>
              ) : null}
            </div>
            <div className="tips">
              <div className="tip">
                <Icon name="info" />
                <p>
                  <b>Use your X username and password.</b> Google and Apple sign-in usually don't work inside desktop apps.
                </p>
              </div>
              <div className="tip">
                <Icon name="lock" />
                <p>
                  <b>Your password goes to X, not to Kotodama.</b> Kotodama reads what X shows you in this window.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
      <footer className="ob-f">
        <BackButton onClick={onBack} />
        <span className="grow" />
        <FooterNote>Sign in to X to continue</FooterNote>
        <NextButton disabled />
      </footer>
    </section>
  );
}

function SignedIn({ account, onBack, onNext }: { account?: XAccount } & StepNav) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Signing out drops the session; the step then shows X's sign-in page again.
  const switchAccount = async () => {
    setBusy(true);
    setError(null);
    try {
      await window.koto.x.signOut();
    } catch (e) {
      setError(`Couldn't sign out of X. ${errorMessage(e)} Try again.`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="step" aria-labelledby="h-xdone">
      <div className="ob-body" data-xclip>
        <div className="ob-col mid">
          <h1 className="h1" id="h-xdone" tabIndex={-1}>
            Signed in to X
          </h1>
          <p className="lede">Kotodama keeps this session on this PC. You can sign out any time in Settings.</p>
          <div className="who">
            <Avatar who={account} size="l" me />
            <div className="who-t">
              <p className="who-n">
                <b>{account?.name || 'Your X account'}</b>
                {account ? <span>@{account.handle}</span> : null}
              </p>
              <p className="okline">
                <Icon name="checkc" />
                Signed in
              </p>
            </div>
            <button type="button" className="btn btn-s btn-sm" aria-busy={busy || undefined} disabled={busy} onClick={switchAccount}>
              Use another account
            </button>
          </div>
          {error ? (
            <p className="errline mt-12" role="alert">
              <Icon name="alert" />
              {error}
            </p>
          ) : null}
          <p className="lbl mt-24">What Kotodama does with this session</p>
          <ul className="rows perm">
            <li>
              <Icon name="eye" />
              Reads the posts X loads in the views you open
            </li>
            <li>
              <Icon name="insert" />
              Puts your draft in X's reply box when you choose Insert
            </li>
            <li>
              <Icon name="shield" />
              Never posts, likes, follows or scrolls on its own
            </li>
          </ul>
        </div>
      </div>
      <footer className="ob-f">
        <BackButton onClick={onBack} />
        <span className="grow" />
        <NextButton onClick={onNext} />
      </footer>
    </section>
  );
}
