// The app shell from SCREENS.md §4: title bar, rail, and the overlays any
// screen can open (account menu, command palette, X sign-in, sign-out, toasts).

import { useEffect, type ReactNode } from 'react';
import type { ViewName } from '@shared/ipc';
import { closeOverlay, dismissToast, navigate, openOverlay, pushToast, reportError, useApp } from '@/lib/store';
import { Icon, Logo, type IconName } from './Icon';
import { Overlay, dismissOverlay } from './Overlay';
import { Palette } from './Palette';
import { Avatar } from './ui';
import { XSlot } from './XSlot';

const RAIL: { view: ViewName; label: string; icon: IconName }[] = [
  { view: 'desk', label: 'Desk', icon: 'desk' },
  { view: 'deck', label: 'Deck', icon: 'cols' },
  { view: 'voices', label: 'Voices', icon: 'mic' },
  { view: 'sent', label: 'Sent', icon: 'hist' },
];

export function Shell({ children }: { children: ReactNode }) {
  const view = useApp((s) => s.view);
  useGlobalKeys();
  return (
    <div className="win" data-view={view}>
      <TitleBar />
      <div className="main">
        <Rail />
        {children}
      </div>
      <AccountMenu />
      <Palette />
      <LoginSheet />
      <SignOutConfirm />
      <Toasts />
    </div>
  );
}

export function TitleBar({ bare }: { bare?: boolean }) {
  return (
    <header className="tb">
      <div className="brand">
        <Logo />
        <b>Kotodama</b>
        <span className="jp" lang="ja">
          言霊
        </span>
      </div>
      {bare ? (
        <span className="grow" />
      ) : (
        <button type="button" className="find" onClick={() => openOverlay('palette')}>
          <Icon name="search" />
          Search X, or jump to a post
          <span className="kbd">Ctrl K</span>
        </button>
      )}
      <div className="tbr">{bare ? null : <SessionPill />}</div>
      <div className="wco" />
    </header>
  );
}

function SessionPill() {
  const session = useApp((s) => s.session);
  if (session.status === 'signed-in') {
    return (
      <span className="sess" title={`Signed in to x.com as @${session.account?.handle ?? ''}`}>
        <i aria-hidden="true" />
        x.com as @{session.account?.handle ?? '…'}
      </span>
    );
  }
  if (session.status === 'expired' || session.status === 'signed-out') {
    return (
      <button type="button" className="sess warn" onClick={() => openOverlay('login')}>
        <i aria-hidden="true" />
        {session.status === 'expired' ? 'x.com session ended' : 'Sign in to X'}
      </button>
    );
  }
  return null;
}

function Rail() {
  const view = useApp((s) => s.view);
  const account = useApp((s) => s.session.account);
  return (
    <nav className="rail" aria-label="Views">
      {RAIL.map((r, i) => (
        <button
          key={r.view}
          type="button"
          className="rb"
          aria-current={view === r.view ? 'page' : undefined}
          aria-label={r.label}
          title={`${r.label} (Ctrl ${i + 1})`}
          onClick={() => navigate(r.view)}
        >
          <Icon name={r.icon} />
        </button>
      ))}
      <span className="sp" />
      <button type="button" className="rb" aria-current={view === 'settings' ? 'page' : undefined} aria-label="Settings" title="Settings (Ctrl ,)" onClick={() => navigate('settings')}>
        <Icon name="gear" />
      </button>
      <button type="button" className="me" aria-label={account ? `Account @${account.handle}` : 'Account'} onClick={() => openOverlay('account')}>
        {(account?.name || account?.handle || 'You').trim().charAt(0).toUpperCase()}
      </button>
    </nav>
  );
}

function AccountMenu() {
  const session = useApp((s) => s.session);
  const columns = useApp((s) => s.settings.columns);
  const account = session.account;

  const openProfile = async () => {
    if (!account) {
      openOverlay('login');
      return;
    }
    const has = columns.some((c) => c.kind === 'profile' && c.param?.toLowerCase() === account.handle.toLowerCase());
    try {
      if (!has) await window.koto.columns.add({ kind: 'profile', title: 'Your profile', param: account.handle });
      navigate('deck');
    } catch (error) {
      reportError(error);
    }
  };

  return (
    <Overlay id="account" variant="clear">
      <div className="pop acct-pop" role="menu" aria-label="Account" style={{ left: 64, bottom: 12, width: 264 }}>
        <div className="acct">
          <Avatar who={account} me />
          <div>
            <b>{account?.name ?? 'Not signed in'}</b>
            <span>{account ? `@${account.handle}` : 'x.com'}</span>
          </div>
        </div>
        <div className="msep" />
        <button type="button" className="mi" role="menuitem" onClick={openProfile}>
          <Icon name="user" />
          Open my profile in Deck
        </button>
        <button type="button" className="mi" role="menuitem" disabled>
          <Icon name="users" />
          Add another X account<span className="meta">Later</span>
        </button>
        {session.status === 'signed-in' ? (
          <button type="button" className="mi" role="menuitem" onClick={() => openOverlay('signout')}>
            <Icon name="logout" />
            Sign out of X
          </button>
        ) : (
          <button type="button" className="mi" role="menuitem" onClick={() => openOverlay('login')}>
            <Icon name="logout" />
            Sign in to X
          </button>
        )}
        <div className="msep" />
        <button type="button" className="mi" role="menuitem" onClick={() => navigate('settings')}>
          <Icon name="gear" />
          Settings<span className="kbd">Ctrl ,</span>
        </button>
        <button type="button" className="mi" role="menuitem" onClick={() => navigate('settings', 'shortcuts')}>
          <Icon name="keyboard" />
          Keyboard shortcuts
        </button>
      </div>
    </Overlay>
  );
}

/** "Sign in to X again": X's own sign-in page in a sheet. */
function LoginSheet() {
  const open = useApp((s) => s.overlay?.id === 'login');
  const session = useApp((s) => s.session);

  useEffect(() => {
    if (open) void window.koto.x.startLogin().catch(reportError);
  }, [open]);

  useEffect(() => {
    if (open && session.status === 'signed-in') {
      closeOverlay();
      pushToast({ kind: 'ok', text: `Signed in to X as @${session.account?.handle ?? ''}.` });
    }
  }, [open, session]);

  return (
    <Overlay id="login">
      <div className="dialog login-sheet" role="dialog" aria-label="Sign in to X">
        <div className="dlg-h">
          <h2>Sign in to X</h2>
          <span className="tag-x">x.com</span>
          <button type="button" className="ib" aria-label="Close" onClick={closeOverlay}>
            <Icon name="x" />
          </button>
        </div>
        <XSlot id="login" className="login-x">
          <div className="login-wait">
            <span className="spin" aria-hidden="true" />
            Opening x.com…
          </div>
        </XSlot>
        <div className="dlg-f">
          <span className="left">Use your X username and password. Google and Apple sign-in usually don't work inside desktop apps.</span>
        </div>
      </div>
    </Overlay>
  );
}

function SignOutConfirm() {
  const signOut = async () => {
    try {
      await window.koto.x.signOut();
      closeOverlay();
      pushToast({ kind: 'info', text: 'Signed out of X on this PC.' });
    } catch (error) {
      reportError(error);
    }
  };
  return (
    <Overlay id="signout">
      <div className="dialog" role="alertdialog" aria-label="Sign out of X?" style={{ width: 460 }}>
        <div className="dlg-h">
          <h2>Sign out of X?</h2>
        </div>
        <div className="dlg-b">
          <p className="lede" style={{ marginTop: 0 }}>
            Kotodama closes your columns and forgets the x.com session on this PC. Your voices, drafts and Sent history stay here.
          </p>
        </div>
        <div className="dlg-f">
          <button type="button" className="btn btn-s" onClick={closeOverlay}>
            Cancel
          </button>
          <button type="button" className="btn btn-d" onClick={signOut}>
            Sign out of X
          </button>
        </div>
      </div>
    </Overlay>
  );
}

function Toasts() {
  const toasts = useApp((s) => s.toasts);
  if (!toasts.length) return null;
  const icon: Record<string, IconName> = { info: 'info', ok: 'checkc', warn: 'alert', error: 'alert' };
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.kind}`} role="status">
          <Icon name={icon[t.kind]} className={t.kind === 'ok' ? 'ok' : t.kind === 'error' || t.kind === 'warn' ? 'bad' : undefined} />
          {t.text}
          {t.action ? (
            <button
              type="button"
              className="act"
              onClick={() => {
                dismissToast(t.id);
                navigate(t.action!.view);
              }}
            >
              {t.action.label}
            </button>
          ) : (
            <button type="button" className="act x" aria-label="Dismiss" onClick={() => dismissToast(t.id)}>
              <Icon name="x" />
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

const VIEW_KEYS: Record<string, ViewName> = { '1': 'desk', '2': 'deck', '3': 'voices', '4': 'sent' };

function useGlobalKeys() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && useApp.getState().overlay) {
        e.preventDefault();
        dismissOverlay();
        return;
      }
      if (!e.ctrlKey || e.altKey || e.metaKey) return;
      const key = e.key.toLowerCase();
      if (key === 'k' && !e.shiftKey) {
        e.preventDefault();
        if (useApp.getState().overlay?.id === 'palette') closeOverlay();
        else openOverlay('palette');
      } else if (VIEW_KEYS[key] && !e.shiftKey) {
        e.preventDefault();
        navigate(VIEW_KEYS[key]);
      } else if (key === ',') {
        e.preventDefault();
        navigate('settings');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
