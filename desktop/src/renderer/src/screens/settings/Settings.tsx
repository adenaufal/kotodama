// Settings (SCREENS.md §5.6), ported from design/prototype/settings.html: the
// section nav on the left, one section on the right. Every control saves as it
// changes, through updateSettings.
//
// Deep links: #view=settings&section=general | ai | x | queue | shortcuts |
// privacy | about, plus open=clear (and the shell's open=signout | login).

import { useState, type MouseEvent, type ReactNode } from 'react';
import { agoLong } from '@shared/format';
import type { QueueRules, Settings as SettingsData } from '@shared/types';
import { Icon, Logo, type IconName } from '@/components/Icon';
import { Avatar, Check, ChipInput, Seg, Spinner } from '@/components/ui';
import { navigate, openOverlay, pushToast, reportError, updateSettings, useApp } from '@/lib/store';
import { ClearHistory } from '../sent/ClearHistory';
import { ABOUT, AiSection } from './AiSection';
import { RowSwitch, save } from './common';
import './settings.css';

const SECTIONS: { id: string; label: string; icon: IconName }[] = [
  { id: 'general', label: 'General', icon: 'gear' },
  { id: 'ai', label: 'AI', icon: 'cpu' },
  { id: 'x', label: 'X account', icon: 'at' },
  { id: 'queue', label: 'Queue', icon: 'filter' },
  { id: 'shortcuts', label: 'Shortcuts', icon: 'keyboard' },
  { id: 'privacy', label: 'Privacy and data', icon: 'lock' },
  { id: 'about', label: 'About', icon: 'info' },
];

const SOURCE_URL = 'https://gitlab.com/adenaufal/kotodama';
const LICENSE_URL = 'https://gitlab.com/adenaufal/kotodama/-/blob/main/LICENSE';

// <html data-reduce-motion> and data-density follow the settings from boot on, so
// the CSS can honour them on every screen, not only after a visit here.
function syncRootFlags(general: SettingsData['general']): void {
  const root = document.documentElement;
  if (general.reduceMotion) root.dataset.reduceMotion = 'true';
  else delete root.dataset.reduceMotion;
  root.dataset.density = general.density;
}
if (typeof document !== 'undefined') {
  syncRootFlags(useApp.getState().settings.general);
  useApp.subscribe((s, prev) => {
    if (s.settings.general !== prev.settings.general) syncRootFlags(s.settings.general);
  });
}

export function Settings() {
  const raw = useApp((s) => s.section);
  const section = SECTIONS.find((s) => s.id === raw)?.id ?? 'general';
  const pane: Record<string, ReactNode> = {
    general: <General />,
    ai: <AiSection />,
    x: <XAccount />,
    queue: <Queue />,
    shortcuts: <Shortcuts />,
    privacy: <Privacy />,
    about: <About />,
  };

  return (
    <div data-screen="settings">
      <section className="sheet set" aria-label="Settings">
        <header className="sh">
          <h2>Settings</h2>
          <span className="grow" />
          <span className="ct">Changes save as you make them</span>
        </header>
        <div className="split">
          <nav className="snav" aria-label="Settings sections">
            {SECTIONS.map((s) => (
              <button key={s.id} type="button" aria-current={s.id === section ? 'true' : undefined} onClick={() => navigate('settings', s.id)}>
                <Icon name={s.icon} />
                {s.label}
              </button>
            ))}
          </nav>
          {/* Keyed by section, so each one opens scrolled to the top. */}
          <div className="pane" key={section}>
            {pane[section]}
          </div>
        </div>
      </section>
      <ClearHistory />
    </div>
  );
}

function General() {
  const g = useApp((s) => s.settings.general);
  const setStart = async (on: boolean) => {
    try {
      const applied = await window.koto.app.setStartWithWindows(on);
      await updateSettings({ general: { startWithWindows: applied } });
    } catch (error) {
      reportError(error, "Couldn't change Start with Windows.");
    }
  };

  return (
    <section className="col-text" aria-labelledby="h-general">
      <h3 className="h1" id="h-general">
        General
      </h3>
      <p className="lede">How Kotodama starts and looks on this PC.</p>
      <div className="rows">
        <div className="row">
          <div className="rt">
            <b id="g-start">Start with Windows</b>
            <span id="g-start-d">Opens Kotodama, minimized, when you sign in to Windows.</span>
          </div>
          <div className="rc">
            <RowSwitch id="g-start" checked={g.startWithWindows} onChange={setStart} />
          </div>
        </div>
        <div className="row">
          <div className="rt">
            <b>Open on</b>
            <span>The view you see first when Kotodama opens.</span>
          </div>
          <div className="rc">
            <Seg
              label="Open on"
              value={g.openOn}
              options={[
                { value: 'desk', label: 'Desk' },
                { value: 'deck', label: 'Deck' },
              ]}
              onChange={(openOn) => save({ general: { openOn } })}
            />
          </div>
        </div>
        <div className="row">
          <div className="rt">
            <label htmlFor="g-lang">App language</label>
            <span id="g-lang-d">Menus and labels are in English for now. Bahasa Indonesia comes later. Each voice sets the language of its own drafts.</span>
          </div>
          <div className="rc">
            <select className="input" id="g-lang" aria-describedby="g-lang-d" value={g.appLanguage} onChange={(e) => save({ general: { appLanguage: e.target.value as 'en' | 'id' } })}>
              <option value="en">English</option>
              <option value="id" lang="id" disabled>
                Bahasa Indonesia (later)
              </option>
            </select>
          </div>
        </div>
        <div className="row">
          <div className="rt">
            <b id="g-theme">Theme</b>
            <span>Light only for now.</span>
          </div>
          <div className="rc">
            <div className="seg" role="group" aria-labelledby="g-theme">
              <button type="button" aria-pressed="true">
                Light
              </button>
              <button type="button" aria-pressed="false" disabled>
                <span className="dim">Match Windows</span>
                <span className="soon">Later</span>
              </button>
              <button type="button" aria-pressed="false" disabled>
                <span className="dim">Dark</span>
                <span className="soon">Later</span>
              </button>
            </div>
          </div>
        </div>
        <div className="row">
          <div className="rt">
            <b>Density</b>
            <span>Compact fits more posts in the queue and in Deck columns.</span>
          </div>
          <div className="rc">
            <Seg
              label="Density"
              value={g.density}
              options={[
                { value: 'comfortable', label: 'Comfortable' },
                { value: 'compact', label: 'Compact' },
              ]}
              onChange={(density) => save({ general: { density } })}
            />
          </div>
        </div>
        <div className="row">
          <div className="rt">
            <b id="g-motion">Reduce motion</b>
            <span id="g-motion-d">Stops highlights and dialogs from animating. Always on when Windows animations are off.</span>
          </div>
          <div className="rc">
            <RowSwitch id="g-motion" checked={g.reduceMotion} onChange={(reduceMotion) => save({ general: { reduceMotion } })} />
          </div>
        </div>
      </div>
    </section>
  );
}

function XAccount() {
  const session = useApp((s) => s.session);
  const account = session.account;
  const signedIn = session.status === 'signed-in';
  const state: Record<typeof session.status, ReactNode> = {
    'signed-in': (
      <>
        <span className="dot ok" aria-hidden="true" />
        {session.checkedAt ? `Session healthy, checked ${agoLong(session.checkedAt)} ago` : 'Session healthy'}
      </>
    ),
    expired: (
      <>
        <span className="dot warn" aria-hidden="true" />
        Session ended. Sign in again so Kotodama can read what X shows you.
      </>
    ),
    'signed-out': (
      <>
        <span className="dot" aria-hidden="true" />
        Not signed in to X in Kotodama
      </>
    ),
    unknown: (
      <>
        <Spinner />
        Checking your x.com session…
      </>
    ),
  };

  return (
    <section className="col-text" aria-labelledby="h-x">
      <h3 className="h1" id="h-x">
        X account
      </h3>
      <p className="lede">Kotodama works inside your own x.com session. You sign in to X itself, so your password goes to X, not to Kotodama.</p>
      <div className="acct-card">
        {account ? (
          <Avatar who={account} size="l" me />
        ) : (
          <span className="av l none" aria-hidden="true">
            <Icon name="user" />
          </span>
        )}
        <div className="who">
          <p className="who-n">
            <b>{account?.name ?? 'X account'}</b>
            {account ? <span className="h">@{account.handle}</span> : null}
            <span className="tag-x">x.com</span>
          </p>
          <p className="who-s" role="status">
            {state[session.status]}
          </p>
        </div>
        {signedIn ? (
          <button type="button" className="btn btn-s" onClick={() => openOverlay('signout')}>
            <Icon name="logout" />
            Sign out of X
          </button>
        ) : session.status !== 'unknown' ? (
          <button type="button" className="btn btn-p" onClick={() => openOverlay('login')}>
            <Icon name="user" />
            Sign in to X
          </button>
        ) : null}
      </div>
      <h4 className="h2 mt-32">What Kotodama does with your X session</h4>
      <ul className="does">
        <li>
          <Icon name="check" className="yes" />
          <span>
            <b>Reads posts X loads in your open columns,</b> and the conversations you open in Desk.
          </span>
        </li>
        <li>
          <Icon name="check" className="yes" />
          <span>
            <b>Puts drafts in X's reply box.</b> You check them there and press Reply yourself.
          </span>
        </li>
        <li>
          <Icon name="x" className="no" />
          <span>
            <b>Never posts or presses Reply.</b> Every reply goes out from X's own composer.
          </span>
        </li>
        <li>
          <Icon name="x" className="no" />
          <span>
            <b>Never scrolls or browses by itself.</b> If you don't open it, Kotodama doesn't read it.
          </span>
        </li>
        <li>
          <Icon name="x" className="no" />
          <span>
            <b>Never calls X's servers directly.</b> No X API, and no requests of its own.
          </span>
        </li>
      </ul>
      <div className="banner multi mt-24">
        <Icon name="info" />
        <span>
          <b>Signed up with Google or Apple?</b> Those sign-in buttons usually don't work inside desktop apps. Set a password for your X account in your browser first, then sign in
          here with your username and that password.
        </span>
      </div>
    </section>
  );
}

const PREFER: { key: keyof QueueRules['prefer']; label: string }[] = [
  { key: 'questionsToYou', label: 'Questions asked to you' },
  { key: 'mentions', label: 'Mentions and replies to you' },
  { key: 'mutuals', label: 'People you follow back' },
  { key: 'fresh', label: 'Posts under 2 hours old' },
];

const SKIP: { key: keyof QueueRules['skip']; label: string }[] = [
  { key: 'giveaways', label: 'Giveaways and promos' },
  { key: 'bigThreads', label: 'Threads with 300+ replies' },
];

function Queue() {
  const q = useApp((s) => s.settings.queue);
  return (
    <section className="col-text" aria-labelledby="h-queue">
      <h3 className="h1" id="h-queue">
        Queue
      </h3>
      <p className="lede">What counts as worth a reply. Kotodama ranks only the posts X loads in your open columns, and changes here re-rank the queue right away.</p>
      <div className="rows">
        <div className="row stack">
          <div className="rt">
            <b id="q-topics">Topics</b>
            <span>Posts about these rank higher.</span>
          </div>
          <div role="group" aria-labelledby="q-topics">
            <ChipInput values={q.topics} onChange={(topics) => save({ queue: { topics } })} addLabel="Add topic" />
          </div>
        </div>
        <div className="row pair">
          <div role="group" aria-labelledby="q-first">
            <p className="gt" id="q-first">
              Put first
            </p>
            <p className="gd">These rank higher in the queue.</p>
            <div className="checks">
              {PREFER.map((p) => (
                <Check key={p.key} checked={q.prefer[p.key]} onChange={(on) => save({ queue: { prefer: { ...q.prefer, [p.key]: on } } })}>
                  {p.label}
                </Check>
              ))}
            </div>
          </div>
          <div role="group" aria-labelledby="q-out">
            <p className="gt" id="q-out">
              Leave out
            </p>
            <p className="gd">These never reach the queue.</p>
            <div className="checks">
              {SKIP.map((p) => (
                <Check key={p.key} checked={q.skip[p.key]} onChange={(on) => save({ queue: { skip: { ...q.skip, [p.key]: on } } })}>
                  {p.label}
                </Check>
              ))}
              {/* X doesn't show muted accounts' posts in the first place. */}
              <Check checked disabled onChange={() => undefined} note="Managed on X">
                Accounts you muted on X
              </Check>
            </div>
          </div>
        </div>
        <div className="row">
          <div className="rt">
            <b>Languages</b>
            <span>Posts in these languages can reach the queue.</span>
          </div>
          <div className="rc">
            <Seg
              label="Languages"
              value={q.languages}
              options={[
                { value: 'both', label: 'Both' },
                { value: 'en', label: 'English' },
                { value: 'id', label: 'Indonesian' },
              ]}
              onChange={(languages) => save({ queue: { languages } })}
            />
          </div>
        </div>
        <div className="row">
          <div className="rt">
            <b>Freshness</b>
            <span>Posts older than this drop out of the queue.</span>
          </div>
          <div className="rc">
            <Seg
              label="Freshness"
              value={q.freshness}
              options={[
                { value: '1h', label: '1h' },
                { value: '6h', label: '6h' },
                { value: '24h', label: '24h' },
              ]}
              onChange={(freshness) => save({ queue: { freshness } })}
            />
          </div>
        </div>
      </div>
    </section>
  );
}

const K = ({ children }: { children: ReactNode }) => <kbd className="kbd">{children}</kbd>;

const KEYS: { group: string; rows: { label: string; keys: ReactNode }[] }[] = [
  {
    group: 'Queue',
    rows: [
      {
        label: 'Move down or up the queue',
        keys: (
          <>
            <K>J</K>
            <span className="ks">/</span>
            <K>K</K>
          </>
        ),
      },
      { label: 'Reply to the selected post', keys: <K>R</K> },
      { label: 'Skip the selected post', keys: <K>E</K> },
    ],
  },
  {
    group: 'Drafts',
    rows: [
      {
        label: 'Draft replies',
        keys: (
          <>
            <K>Ctrl</K>
            <K>Enter</K>
          </>
        ),
      },
      {
        label: 'Insert the draft into X',
        keys: (
          <>
            <K>Ctrl</K>
            <K>Shift</K>
            <K>I</K>
          </>
        ),
      },
    ],
  },
  {
    group: 'Anywhere',
    rows: [
      {
        label: 'Open the command palette',
        keys: (
          <>
            <K>Ctrl</K>
            <K>K</K>
          </>
        ),
      },
      {
        label: 'Go to Desk, Deck, Voices or Sent',
        keys: (
          <>
            <K>Ctrl</K>
            <K>1</K>
            <span className="ks">to</span>
            <K>4</K>
          </>
        ),
      },
      {
        label: 'Open settings',
        keys: (
          <>
            <K>Ctrl</K>
            <K>,</K>
          </>
        ),
      },
      { label: 'Close a dialog or menu', keys: <K>Esc</K> },
    ],
  },
];

function Shortcuts() {
  return (
    <section className="col-text" aria-labelledby="h-keys">
      <h3 className="h1" id="h-keys">
        Keyboard shortcuts
      </h3>
      <p className="lede">Work through the queue without the mouse. Letter keys pause while you type.</p>
      <table className="keys" aria-labelledby="h-keys">
        {KEYS.map((g) => (
          <tbody key={g.group}>
            <tr>
              <th scope="rowgroup" colSpan={2}>
                {g.group}
              </th>
            </tr>
            {g.rows.map((r) => (
              <tr key={r.label}>
                <th scope="row">{r.label}</th>
                <td>{r.keys}</td>
              </tr>
            ))}
          </tbody>
        ))}
      </table>
      <p className="hint mt-16">You can't change these yet.</p>
    </section>
  );
}

function Privacy() {
  const privacy = useApp((s) => s.settings.privacy);
  const company = useApp((s) => ABOUT[s.settings.ai.provider].company);
  const [exporting, setExporting] = useState(false);

  const exportData = async () => {
    setExporting(true);
    try {
      const path = await window.koto.app.exportData();
      if (path) pushToast({ kind: 'ok', text: `Saved your data to ${path}` });
    } catch (error) {
      reportError(error, "Couldn't export your data.");
    } finally {
      setExporting(false);
    }
  };

  return (
    <section className="col-text" aria-labelledby="h-privacy">
      <h3 className="h1" id="h-privacy">
        Privacy and data
      </h3>
      <p className="lede">Your voices, reply history and settings are stored on this PC.</p>
      <div className="rows">
        <div className="row">
          <div className="rt">
            <b id="p-hist">Keep reply history</b>
            <span id="p-hist-d">Saves your drafts and replies so Sent can show them.</span>
          </div>
          <div className="rc">
            <RowSwitch id="p-hist" checked={privacy.keepHistory} onChange={(keepHistory) => save({ privacy: { keepHistory } })} />
          </div>
        </div>
        <div className="row">
          <div className="rt">
            <b>Saved replies</b>
            <span>Clearing deletes saved drafts and replies from this PC. Nothing changes on X.</span>
          </div>
          <div className="rc">
            <button type="button" className="btn btn-s" onClick={() => openOverlay('clear')}>
              <Icon name="trash" />
              Clear history
            </button>
          </div>
        </div>
        <div className="row">
          <div className="rt">
            <b>Export your data</b>
            <span>Voices, reply history and settings in one JSON file. Your API key is never included.</span>
          </div>
          <div className="rc">
            <button type="button" className="btn btn-s" disabled={exporting} aria-busy={exporting || undefined} onClick={exportData}>
              <Icon name="download" />
              Export as JSON
            </button>
          </div>
        </div>
        <div className="row">
          <div className="rt">
            <b id="p-logs">Diagnostic logs</b>
            <span id="p-logs-d">Saves errors to a file on this PC, for when you report a problem. Post text and drafts are never logged.</span>
          </div>
          <div className="rc">
            <RowSwitch id="p-logs" checked={privacy.diagnostics} onChange={(diagnostics) => save({ privacy: { diagnostics } })} />
          </div>
        </div>
      </div>
      <div className="leaves">
        <h4>What leaves this PC</h4>
        <p>
          Only the text and images of posts you open. They go to {company}, with your intent and voice, so it can read the post and write your drafts. Your history, voices and
          settings stay here.
        </p>
      </div>
    </section>
  );
}

function About() {
  const version = useApp((s) => s.version);
  const [checked, setChecked] = useState(false);
  const open = (url: string) => (e: MouseEvent) => {
    e.preventDefault();
    window.koto.app.openExternal(url).catch((error) => reportError(error));
  };

  return (
    <section className="col-text" aria-labelledby="h-about">
      <div className="about">
        <Logo />
        <div>
          <h3 className="h1" id="h-about">
            Kotodama {version}
          </h3>
          <p className="lede">
            <span className="jp" lang="ja">
              言霊
            </span>{' '}
            means the spirit that lives in words. Kotodama helps you reply on X in your own voice.
          </p>
        </div>
      </div>
      <div className="rows">
        <div className="row">
          <div className="rt">
            <b>Updates</b>
            <span aria-live="polite">
              {checked ? "Updates aren't set up for this build yet. New versions are published on GitLab." : `This is version ${version}.`}
            </span>
          </div>
          <div className="rc">
            <button type="button" className="btn btn-s" onClick={() => setChecked(true)}>
              <Icon name="retry" />
              Check for updates
            </button>
          </div>
        </div>
        <div className="row">
          <p className="links">
            <a className="link" href={SOURCE_URL} onClick={open(SOURCE_URL)}>
              Source on GitLab
              <Icon name="ext" />
            </a>
            <a className="link" href={LICENSE_URL} onClick={open(LICENSE_URL)}>
              Licenses
              <Icon name="ext" />
            </a>
          </p>
        </div>
      </div>
      <p className="made">Made in Jakarta.</p>
    </section>
  );
}
