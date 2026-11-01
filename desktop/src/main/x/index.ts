// x.com integration: the embedded, logged-in X session.
//
// Core code (main/app.ts, main/ipc.ts) uses only the XHost surface below. The
// rest of this folder: urls.ts (where views go and may go), session.ts (who is
// signed in), capture.ts (reading X's responses), parse.ts (turning them into
// Posts), dom.ts and styles.ts (what goes into X's pages), demo.ts (demo
// mode). preload/x.ts draws the marks and "Reply with Kotodama" in columns.
//
// Product rules this module enforces:
// - Kotodama NEVER posts. It never clicks Reply or Post, never sends Enter or
//   Ctrl+Enter to X's composer, and never sends any request that publishes,
//   likes, follows or reposts. It opens X's own reply box with the text in
//   it; the user presses Reply.
// - Kotodama reads only what X itself loads for pages open in the app: Deck
//   columns, the post the user opened, the sign-in page. It never scrolls,
//   never paginates, and never calls X endpoints, from a page or from Node.
//   Capture is passive (capture.ts).
// - Everything parsed from X is untrusted text (sanitize.ts).

import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { app, session, shell, WebContentsView, type BrowserWindow, type Session, type WebContents } from 'electron';
import type { InsertResult, Rect, ViewId } from '@shared/ipc';
import type { Author, Column, Conversation, Post, SourceRef, ViewStatus, XSession } from '@shared/types';
import { DEMO_ACCOUNT } from '../demo-data';
import { Capture } from './capture';
import { X_CHANNELS, type DemoPostedMessage } from './channels';
import { demoCapture, demoColumnPage, demoComposeQuery, demoConversation, demoReply, encodeDemoPage } from './demo';
import * as dom from './dom';
import { conversationFrom, parseCreateTweet, parseResponse } from './parse';
import { cleanId } from './sanitize';
import {
  ACCOUNT_RANK,
  AUTH_COOKIE,
  ID_COOKIE,
  PARTITION,
  accountFromAuthor,
  accountFromPage,
  accountIdFromTwid,
  isXCookieDomain,
  nextStatus,
  parseSavedAccount,
  sameAccount,
  shouldReplace,
  type AccountSource,
  type RankedAccount,
} from './session';
import { COLUMN_CSS, PICK_CSS } from './styles';
import {
  LOGIN_URL,
  TIMELINE_OPERATIONS,
  X_ORIGIN,
  columnParamError,
  columnUrl,
  decideLink,
  intentUrl,
  isSignedOutPage,
  isXPage,
  plainChromeUserAgent,
  postPageUrl,
  timelineCountsFor,
} from './urls';

export interface XEvents {
  /** Posts X loaded in a view (parsed and sanitized), with where they were seen. */
  posts(posts: Post[], source: SourceRef): void;
  /** The reader loaded a post page: the thread around that post. */
  conversation(conversation: Conversation): void;
  session(session: XSession): void;
  views(status: ViewStatus[]): void;
  /** X confirmed a reply the user posted: a CreateTweet response seen in any view. */
  replyPosted(event: { inReplyTo: string; reply: Post }): void;
  /** "Reply with Kotodama" was pressed on a post in a column. */
  openPost(postId: string): void;
  /** State of the insert view. */
  insert(event: { postId: string; state: 'loading' | 'ready' | 'failed'; error?: string }): void;
}

export interface XHostOptions {
  window: BrowserWindow;
  events: XEvents;
  /** Absolute path of the built x.com preload (out/preload/x.js). */
  preloadPath: string;
  /** KOTODAMA_DEMO=1: load local look-alike pages instead of x.com. */
  demo: boolean;
}

/** How long X's reply box may take to appear, per attempt (intent, then the post page). */
const READY_TIMEOUT_MS = 10_000;
/** How long the intent's text may take to show up in the box once the box is there. */
const TEXT_SETTLE_MS = 1_500;
const POLL_MS = 250;
const SCRIPT_TIMEOUT_MS = 2_000;
const DEMO_THREAD_DELAY_MS = 700;
/** After sign-in, how long to wait for the account's handle before saying 'signed-in' anyway. */
const SIGN_IN_WAIT_MS = 5_000;
/** The sign-in view closes this long after sign-in (its page has landed on x.com/home by then). */
const LOGIN_CLOSE_MS = 8_000;
/** The hidden reader is a whole x.com page; it closes when no post was opened for this long. */
const READER_IDLE_MS = 2 * 60_000;
const COOKIE_SETTLE_MS = 400;
const VIEWS_EVENT_MS = 50;
const FOLLOWING_TAB_MS = 12_000;
const MAX_PICKED = 500;
const MAX_PLACEMENTS = 64;
/** Post ids remembered per view to count each post once; the oldest half goes when it fills. */
const MAX_SEEN_IDS = 20_000;
const MAX_ACCOUNT_READS = 8;
const READER_BOUNDS = { x: 0, y: 0, width: 640, height: 960 };

const CREATE_OPERATIONS: ReadonlySet<string> = new Set(['CreateTweet', 'CreateNoteTweet']);
const USER_OPERATIONS: ReadonlySet<string> = new Set(['Viewer', 'UserByScreenName', 'UserByRestId']);
/** Every response capture reads. Anything else X loads is left alone. */
const CAPTURED: ReadonlySet<string> = new Set([...TIMELINE_OPERATIONS, 'TweetDetail', ...CREATE_OPERATIONS, ...USER_OPERATIONS]);

type Role = 'reader' | 'login' | 'insert' | 'column';

interface XView {
  readonly id: string;
  readonly role: Role;
  readonly view: WebContentsView;
  readonly wc: WebContents;
  /** `status.seen` counts the posts this view has loaded since the app started. */
  status: ViewStatus;
  /** Recent post ids, so a post X loads again isn't counted twice. */
  readonly seen: Set<string>;
  capture: Capture | null;
  column?: Column;
  /** What a column shows (its kind and URL); a change reloads it. */
  homeKey?: string;
  shown: boolean;
  /** Bumped on every main-frame navigation, so per-page work runs once per page. */
  loads: number;
}

export class XHost {
  private readonly win: BrowserWindow;
  private readonly events: XEvents;
  private readonly demo: boolean;
  private ses: Session | null = null;
  private state: XSession = { status: 'unknown' };
  private readonly views = new Map<string, XView>();
  /** The last rect the renderer asked for, per view id, applied when the view is (re)created. */
  private readonly placements = new Map<string, Electron.Rectangle | null>();
  private columns: Column[] = [];
  private zoom = 1;
  private readonly columnErrors = new Map<string, string>();
  private picked: string[] = [];
  private accountId: string | null = null;
  private account: RankedAccount | null = null;
  private accountReads = 0;
  private readerFocal: string | null = null;
  private readerDelivered: string | null = null;
  private insertToken = 0;
  private insertTarget: { post: Post; text: string; posted: boolean } | null = null;
  private lastOpen = { id: '', at: 0 };
  private signingOut = false;
  private disposed = false;
  private readonly timers = new Set<NodeJS.Timeout>();
  private cookieTimer: NodeJS.Timeout | null = null;
  private signInTimer: NodeJS.Timeout | null = null;
  private loginCloseTimer: NodeJS.Timeout | null = null;
  private readerIdleTimer: NodeJS.Timeout | null = null;
  private viewsTimer: NodeJS.Timeout | null = null;

  constructor(private readonly options: XHostOptions) {
    this.win = options.window;
    this.events = options.events;
    this.demo = options.demo;
  }

  /** Configure the persistent partition (user agent, permissions, link handling) and check the session. */
  async init(): Promise<void> {
    if (this.ses || this.disposed) return;
    const ses = session.fromPartition(PARTITION);
    this.ses = ses;
    ses.setUserAgent(plainChromeUserAgent(ses.getUserAgent()));
    // X gets no camera, microphone, location or notifications. Copying to the
    // clipboard (X's "Copy link") is the one thing it may do.
    ses.setPermissionRequestHandler((_wc, permission, callback) => callback(permission === 'clipboard-sanitized-write'));
    ses.setPermissionCheckHandler((_wc, permission) => permission === 'clipboard-sanitized-write');
    ses.on('will-download', (event) => event.preventDefault());

    if (this.demo) {
      // Demo mode makes no network calls: the look-alike pages are local files,
      // and anything that still tries to reach the network is cancelled.
      ses.webRequest.onBeforeRequest((details, callback) => callback({ cancel: /^(?:https?|wss?):/i.test(details.url) }));
      this.accountId = DEMO_ACCOUNT.id;
      this.account = { account: { ...DEMO_ACCOUNT }, rank: ACCOUNT_RANK.graphql };
      this.state = { status: 'signed-in', account: { ...DEMO_ACCOUNT }, checkedAt: new Date().toISOString() };
      return;
    }

    this.account = this.loadSavedAccount();
    ses.cookies.on('changed', this.onCookieChanged);
    await this.checkSession(false);
  }

  getSession(): XSession {
    const { status, account, checkedAt } = this.state;
    return { status, ...(account ? { account: { ...account } } : {}), ...(checkedAt ? { checkedAt } : {}) };
  }

  async refreshSession(): Promise<XSession> {
    if (this.demo || this.disposed) return this.getSession();
    await this.checkSession(true);
    if (this.state.status === 'signed-in') void this.readAccountFromViews();
    return this.getSession();
  }

  /** Load x.com's sign-in flow into the 'login' view. */
  async startLogin(): Promise<void> {
    if (this.closed()) return;
    this.loginCloseTimer = this.cancel(this.loginCloseTimer);
    const xv = this.views.get('login') ?? this.createView('login', 'login');
    this.load(xv, this.demo ? this.demoUrl('login.html') : LOGIN_URL);
  }

  /** Clear the X partition (cookies, storage) and close every x.com view. */
  async signOut(): Promise<void> {
    if (this.disposed) return;
    this.signingOut = true;
    this.cookieTimer = this.cancel(this.cookieTimer);
    this.signInTimer = this.cancel(this.signInTimer);
    this.loginCloseTimer = this.cancel(this.loginCloseTimer);
    this.readerIdleTimer = this.cancel(this.readerIdleTimer);
    this.insertToken++;
    this.insertTarget = null;
    this.readerFocal = null;
    for (const id of [...this.views.keys()]) this.destroyView(id);
    try {
      if (!this.demo && this.ses) {
        await this.ses.clearStorageData();
        await this.ses.clearCache();
        await this.ses.clearAuthCache();
      }
    } catch (error) {
      console.error('[x] Clearing the x.com partition failed:', error);
    } finally {
      // Cookie events from the clearing must not turn into 'expired'.
      this.cookieTimer = this.cancel(this.cookieTimer);
      this.forgetAccount();
      this.signingOut = false;
      this.commit({ status: 'signed-out', checkedAt: new Date().toISOString() }, true);
    }
  }

  /** Show a view over `rect` (CSS px of the window), or hide it with null. */
  place(id: ViewId, rect: Rect | null): void {
    if (this.closed() || !isPlaceable(id)) return;
    const box = rect ? toBounds(rect) : null;
    this.placements.delete(id);
    this.placements.set(id, box);
    if (this.placements.size > MAX_PLACEMENTS) {
      const oldest = this.placements.keys().next().value;
      if (oldest !== undefined) this.placements.delete(oldest);
    }
    const xv = this.views.get(id);
    if (xv) this.applyPlacement(xv, box);
  }

  async snapshot(id: ViewId): Promise<string | null> {
    const xv = isPlaceable(id) ? this.views.get(id) : undefined;
    if (!xv || xv.wc.isDestroyed()) return null;
    try {
      const image = await xv.wc.capturePage();
      return image.isEmpty() ? null : image.toDataURL();
    } catch {
      return null;
    }
  }

  /**
   * Zoom for X's own pages (1, or below 1 for Settings > Density > Compact).
   * Applies to open views now and to every page as it loads.
   */
  setZoom(factor: number): void {
    const next = Number.isFinite(factor) ? Math.min(1.5, Math.max(0.5, factor)) : 1;
    if (next === this.zoom) return;
    this.zoom = next;
    for (const xv of this.views.values()) if (!xv.wc.isDestroyed()) xv.wc.setZoomFactor(next);
  }

  /** Create views for new columns, close removed ones, keep the rest as they are. */
  syncColumns(columns: Column[]): void {
    if (this.closed()) return;
    this.columns = (Array.isArray(columns) ? columns : []).filter((c) => !!c && typeof c.id === 'string' && /^[\w-]{1,100}$/.test(c.id));
    const wanted = new Map(this.columns.map((c) => [columnViewId(c.id), c] as const));
    // Columns load only while signed in.
    const signedIn = this.state.status === 'signed-in';
    for (const xv of [...this.views.values()]) {
      if (xv.role === 'column' && (!signedIn || !wanted.has(xv.id))) this.destroyView(xv.id);
    }
    this.columnErrors.clear();
    if (signedIn) {
      for (const [id, column] of wanted) {
        const key = this.columnKey(column);
        if (!key) {
          this.destroyView(id);
          this.columnErrors.set(id, columnParamError(column.kind));
          continue;
        }
        const existing = this.views.get(id);
        if (existing && existing.homeKey === key) {
          // Kept as it is, without a reload: the title or the paused flag changed, or nothing did.
          existing.column = column;
          continue;
        }
        const xv = existing ?? this.createView(id, 'column', column);
        xv.column = column;
        xv.homeKey = key;
        this.loadColumn(xv);
      }
    }
    this.queueViews();
  }

  /** Reload one column because the user asked to. It goes back to the column's own page. */
  refreshColumn(id: string): void {
    if (this.closed() || typeof id !== 'string') return;
    const xv = this.views.get(id.startsWith('col:') ? id : columnViewId(id));
    if (xv?.role === 'column') this.loadColumn(xv);
  }

  /** Posts in the queue: columns mark them and show "Reply with Kotodama". */
  setPicked(ids: string[]): void {
    const next = [...new Set((Array.isArray(ids) ? ids : []).map((id) => cleanId(id)).filter((id): id is string => !!id))].slice(0, MAX_PICKED);
    if (next.length === this.picked.length && next.every((id, i) => id === this.picked[i])) return;
    this.picked = next;
    for (const xv of this.views.values()) if (xv.role === 'column') this.sendPicked(xv);
  }

  /** The reader view opens the post page; the thread arrives as a 'conversation' event. */
  async openPost(post: Pick<Post, 'id' | 'url'>): Promise<void> {
    const id = cleanId(post?.id);
    if (!id || this.closed()) return;
    if (this.demo) {
      const conversation = demoConversation(id);
      if (conversation) this.later(DEMO_THREAD_DELAY_MS, () => this.events.conversation(conversation));
      return;
    }
    if (this.state.status !== 'signed-in') return;
    const url = postPageUrl({ id, url: post.url });
    if (!url) return;
    const reader = this.views.get('reader') ?? this.createView('reader', 'reader');
    this.readerFocal = id;
    this.readerDelivered = null;
    this.readerIdleTimer = this.cancel(this.readerIdleTimer);
    this.readerIdleTimer = this.later(READER_IDLE_MS, () => {
      this.readerIdleTimer = null;
      this.readerFocal = null;
      this.destroyView('reader');
    });
    this.load(reader, url);
  }

  /**
   * Open X's reply box for `post` with `text` in it, in the 'insert' view.
   * Never presses Reply: no click on Reply or Post, no Enter, no Ctrl+Enter.
   * The user reads the box and posts it themselves.
   */
  async insert(post: Post, text: string): Promise<InsertResult> {
    const token = ++this.insertToken;
    this.insertTarget = null;
    this.destroyView('insert');
    const postId = cleanId(post?.id);
    if (!postId) return { ok: false, error: "That post can't be opened on X." };
    const fail = (error: string): InsertResult => {
      if (token === this.insertToken) this.events.insert({ postId, state: 'failed', error });
      return { ok: false, error };
    };
    if (this.closed()) return { ok: false, error: 'Kotodama is closing.' };
    if (typeof text !== 'string' || !text.trim()) return fail('The draft is empty. Pick or write a draft first.');
    if (this.state.status !== 'signed-in') return fail('Sign in to X first. Kotodama opens X’s own reply box, which needs your X session.');

    this.events.insert({ postId, state: 'loading' });
    const xv = this.createView('insert', 'insert');
    this.insertTarget = { post, text, posted: false };
    const alive = () => token === this.insertToken && this.views.get('insert') === xv && !xv.wc.isDestroyed();
    const closed: InsertResult = { ok: false, error: 'The reply box was closed.' };

    // 1. X's documented Web Intent: X's own reply composer, with the text in it.
    this.load(xv, this.demo ? this.demoUrl('compose.html', demoComposeQuery(post, text)) : intentUrl(postId, text));
    if ((await this.waitFor(xv, dom.COMPOSER_READY, READY_TIMEOUT_MS, alive)) && (await this.waitForText(xv, alive))) {
      if (!alive()) return closed;
      this.events.insert({ postId, state: 'ready' });
      return { ok: true, via: 'intent' };
    }
    if (!alive()) return closed;
    if (this.demo) return fail("The demo reply box didn't open.");

    // 2. The post's own page: wait for its inline reply box, focus it, type the text in.
    const page = postPageUrl(post);
    if (page) {
      this.load(xv, page);
      if ((await this.waitFor(xv, dom.COMPOSER_READY, READY_TIMEOUT_MS, alive)) && (await this.typeIntoReplyBox(xv, text, alive))) {
        if (!alive()) return closed;
        this.events.insert({ postId, state: 'ready' });
        return { ok: true, via: 'composer' };
      }
    }
    if (!alive()) return closed;
    return fail("X's reply box didn't open. The post may be deleted, or its author may limit who can reply. Copy the draft and reply on x.com.");
  }

  /** Close the insert view. */
  closeInsert(): void {
    this.insertToken++;
    this.insertTarget = null;
    this.destroyView('insert');
  }

  getViews(): ViewStatus[] {
    const out: ViewStatus[] = [];
    for (const column of this.columns) {
      const id = columnViewId(column.id);
      const xv = this.views.get(id);
      const error = this.columnErrors.get(id);
      if (xv) out.push({ ...xv.status });
      else if (error) out.push({ id, state: 'error', seen: 0, error });
    }
    for (const xv of this.views.values()) if (xv.role !== 'column') out.push({ ...xv.status });
    return out;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const timer of this.timers) clearTimeout(timer);
    this.timers.clear();
    this.ses?.cookies.removeListener('changed', this.onCookieChanged);
    for (const id of [...this.views.keys()]) this.destroyView(id);
  }

  // ------------------------------------------------------------------ session

  private readonly onCookieChanged = (_event: Electron.Event, cookie: Electron.Cookie): void => {
    if ((cookie.name !== AUTH_COOKIE && cookie.name !== ID_COOKIE) || !isXCookieDomain(cookie.domain)) return;
    // X rewrites cookies in bursts (remove, then insert); judge the jar once it settles.
    this.cookieTimer = this.cancel(this.cookieTimer);
    this.cookieTimer = this.later(COOKIE_SETTLE_MS, () => {
      this.cookieTimer = null;
      void this.checkSession(true);
    });
  };

  /** Signed in = an auth_token cookie for x.com. The account id comes from twid. */
  private async checkSession(emit: boolean): Promise<void> {
    if (this.demo || !this.ses || this.signingOut || this.disposed) return;
    let jar: Electron.Cookie[];
    try {
      jar = await this.ses.cookies.get({ url: X_ORIGIN });
    } catch {
      return;
    }
    if (this.signingOut || this.disposed) return;
    const auth = jar.some((c) => c.name === AUTH_COOKIE && !!c.value);
    const twid = jar.find((c) => c.name === ID_COOKIE)?.value;
    const status = nextStatus(this.state.status, { auth, twid: !!twid });
    const now = new Date().toISOString();

    if (status !== 'signed-in') {
      this.signInTimer = this.cancel(this.signInTimer);
      const account = status === 'expired' ? (this.state.account ?? this.account?.account) : undefined;
      this.commit({ status, account, checkedAt: now }, emit);
      return;
    }

    const id = accountIdFromTwid(twid) ?? this.accountId;
    if (id && id !== this.accountId) {
      this.accountId = id;
      this.accountReads = 0;
      if (this.account?.account.id !== id) this.account = null;
    }
    const account = this.account?.account;
    if (emit && this.state.status !== 'signed-in' && !account) {
      // Just signed in: give X's page a moment to say whose account it is, so
      // the first 'signed-in' event already names it.
      this.holdSignIn();
      return;
    }
    this.commit({ status, account, checkedAt: now }, emit);
  }

  private holdSignIn(): void {
    if (this.signInTimer) return;
    this.signInTimer = this.later(SIGN_IN_WAIT_MS, () => {
      this.signInTimer = null;
      this.commit({ status: 'signed-in', account: this.account?.account, checkedAt: new Date().toISOString() }, true);
    });
    void this.readAccountFromViews();
  }

  /** Set the session, run what a status change implies, and tell core if anything it shows changed. */
  private commit(next: XSession, emit: boolean): void {
    const prev = this.state;
    this.state = next.account ? next : { status: next.status, ...(next.checkedAt ? { checkedAt: next.checkedAt } : {}) };
    if (prev.status === 'signed-in' && next.status !== 'signed-in') this.leaveSignedIn();
    if (next.status === 'signed-in' && prev.status !== 'signed-in') this.enterSignedIn();
    if (emit && (prev.status !== next.status || !sameAccount(prev.account, next.account))) this.events.session(this.getSession());
  }

  private enterSignedIn(): void {
    if (this.views.has('login')) {
      // The sign-in sheet closes on 'signed-in'. Its page (now x.com/home) can
      // still name the account; after that it is only memory.
      this.loginCloseTimer = this.cancel(this.loginCloseTimer);
      this.loginCloseTimer = this.later(LOGIN_CLOSE_MS, () => {
        this.loginCloseTimer = null;
        if (this.state.status === 'signed-in') this.destroyView('login');
      });
    }
    void this.readAccountFromViews();
  }

  private leaveSignedIn(): void {
    // Columns load only while signed in, and the reader needs the session too.
    // An open reply box stays as it is, so the sheet showing it doesn't go blank.
    for (const xv of [...this.views.values()]) if (xv.role === 'column' || xv.role === 'reader') this.destroyView(xv.id);
    this.readerFocal = null;
    this.readerIdleTimer = this.cancel(this.readerIdleTimer);
  }

  /**
   * Handle, name and avatar, best source first: user objects in X's own
   * GraphQL responses (noteUsers), then window.__INITIAL_STATE__, then the DOM.
   */
  private offerAccount(candidate: ReturnType<typeof accountFromPage>, source: AccountSource): void {
    if (!candidate || candidate.id !== this.accountId || this.signingOut) return;
    if (!shouldReplace(this.account, candidate, source)) return;
    const rank = ACCOUNT_RANK[source];
    const changed = !this.account || !sameAccount(this.account.account, candidate);
    const ranked = !this.account || this.account.rank !== rank;
    this.account = { account: candidate, rank };
    if (changed || ranked) this.saveAccount();
    if (this.signInTimer) {
      this.signInTimer = this.cancel(this.signInTimer);
      this.commit({ status: 'signed-in', account: candidate, checkedAt: new Date().toISOString() }, true);
    } else if (changed && (this.state.status === 'signed-in' || this.state.status === 'expired')) {
      this.commit({ ...this.state, account: candidate }, true);
    }
  }

  private noteUsers(users: Author[]): void {
    if (!this.accountId) return;
    const me = users.find((u) => u.id === this.accountId);
    if (me) this.offerAccount(accountFromAuthor(me), 'graphql');
  }

  private wantsAccount(): boolean {
    if (this.demo || this.signingOut) return false;
    if (this.state.status !== 'signed-in' && !this.signInTimer) return false;
    return !this.account || this.account.rank < ACCOUNT_RANK.state;
  }

  private async readAccountFromViews(): Promise<void> {
    for (const xv of [...this.views.values()]) {
      if (!this.wantsAccount()) return;
      if (!xv.wc.isDestroyed() && xv.status.state === 'live' && isXPage(xv.wc.getURL())) await this.readAccountFrom(xv);
    }
  }

  private async readAccountFrom(xv: XView): Promise<void> {
    if (!this.wantsAccount() || this.accountReads >= MAX_ACCOUNT_READS) return;
    this.accountReads++;
    const state = await this.run<{ id?: unknown }>(xv, dom.READ_INITIAL_STATE, 'main');
    if (!this.accountId) this.accountId = cleanId(state?.id) ?? null;
    if (this.accountId) this.offerAccount(accountFromPage(state, this.accountId), 'state');
    if (!this.wantsAccount() || (this.account && this.account.rank >= ACCOUNT_RANK.dom)) return;
    // X draws its navigation after the load event; give it a moment.
    await sleep(2_500);
    if (!this.wantsAccount() || !this.accountId || xv.wc.isDestroyed() || (this.account && this.account.rank >= ACCOUNT_RANK.dom)) return;
    this.offerAccount(accountFromPage(await this.run<unknown>(xv, dom.READ_ACCOUNT_DOM), this.accountId), 'dom');
  }

  private accountFile(): string {
    return join(app.getPath('userData'), 'x-account.json');
  }

  /** The last account seen on this PC, so the title bar can name it before X's pages load. */
  private loadSavedAccount(): RankedAccount | null {
    try {
      return parseSavedAccount(JSON.parse(readFileSync(this.accountFile(), 'utf8')));
    } catch {
      return null;
    }
  }

  private saveAccount(): void {
    if (this.demo || !this.account) return;
    try {
      writeFileSync(this.accountFile(), JSON.stringify({ ...this.account.account, rank: this.account.rank }), 'utf8');
    } catch {
      // Only a convenience for the next start.
    }
  }

  private forgetAccount(): void {
    this.account = null;
    this.accountId = null;
    this.accountReads = 0;
    if (this.demo) return;
    try {
      rmSync(this.accountFile(), { force: true });
    } catch {
      // nothing to remove
    }
  }

  // ------------------------------------------------------------------ views

  private createView(id: string, role: Role, column?: Column): XView {
    this.destroyView(id);
    const view = new WebContentsView({
      webPreferences: {
        partition: PARTITION,
        preload: this.options.preloadPath,
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
        spellcheck: false,
        // The reader is never shown but must load X's post page at full speed.
        backgroundThrottling: role !== 'reader',
      },
    });
    view.setBackgroundColor('#FFFFFF');
    view.setVisible(false);
    if (role === 'reader') view.setBounds(READER_BOUNDS);
    this.win.contentView.addChildView(view);
    const xv: XView = {
      id,
      role,
      view,
      wc: view.webContents,
      status: { id, state: 'idle', seen: 0 },
      seen: new Set(),
      capture: null,
      column,
      shown: false,
      loads: 0,
    };
    this.views.set(id, xv);
    this.wire(xv);
    // Attached before the first load, so X's first responses are read too.
    if (!this.demo) xv.capture = new Capture(xv.wc, CAPTURED, (operation, json) => this.onCaptured(xv, operation, json));
    const placed = this.placements.get(id);
    if (placed) this.applyPlacement(xv, placed);
    this.queueViews();
    return xv;
  }

  private destroyView(id: string): void {
    const xv = this.views.get(id);
    if (!xv) return;
    this.views.delete(id);
    xv.capture?.stop();
    xv.capture = null;
    if (!this.win.isDestroyed()) this.win.contentView.removeChildView(xv.view);
    // Closes without waiting for beforeunload: a reply box with text in it closes too.
    if (!xv.wc.isDestroyed()) xv.wc.close();
    this.queueViews();
  }

  /** The page itself went away (window.close(), a crash we can't recover from). */
  private forget(xv: XView): void {
    xv.capture?.stop();
    xv.capture = null;
    if (this.views.get(xv.id) !== xv) return;
    this.views.delete(xv.id);
    if (!this.win.isDestroyed()) this.win.contentView.removeChildView(xv.view);
    this.queueViews();
  }

  private applyPlacement(xv: XView, box: Electron.Rectangle | null): void {
    if (xv.wc.isDestroyed() || this.win.isDestroyed()) return;
    if (!box) {
      if (xv.shown) xv.view.setVisible(false);
      xv.shown = false;
      return;
    }
    xv.view.setBounds(box);
    if (!xv.shown) {
      // Sheets (sign-in, the reply box) open above the columns they cover.
      if (xv.role === 'login' || xv.role === 'insert') this.win.contentView.addChildView(xv.view);
      xv.view.setVisible(true);
      xv.shown = true;
    }
  }

  private wire(xv: XView): void {
    const { wc } = xv;
    this.guardLinks(wc, xv.role === 'login');
    wc.on('did-start-navigation', (details) => {
      if (!details.isMainFrame || details.isSameDocument) return;
      xv.loads++;
      xv.capture?.ensure();
      this.setStatus(xv, { state: 'loading', error: undefined });
    });
    wc.on('did-navigate', (_event, url) => this.onNavigated(xv, url));
    wc.on('did-navigate-in-page', (_event, url, isMainFrame) => {
      if (isMainFrame) this.onNavigated(xv, url);
    });
    wc.on('did-fail-load', (_event, code, description, _url, isMainFrame) => {
      // -3 is ERR_ABORTED: a newer load replaced this one.
      if (isMainFrame && code !== -3) this.setStatus(xv, { state: 'error', error: loadError(code, description) });
    });
    wc.on('dom-ready', () => this.onDomReady(xv));
    wc.on('did-finish-load', () => this.onLoaded(xv));
    wc.on('did-stop-loading', () => {
      if (xv.status.state === 'loading') this.setStatus(xv, { state: 'live' });
    });
    wc.on('render-process-gone', (_event, details) => {
      if (details.reason !== 'clean-exit') this.setStatus(xv, { state: 'error', error: 'The x.com page stopped. Refresh to load it again.' });
    });
    wc.on('destroyed', () => this.forget(xv));
    // Messages from preload/x.ts, from this view only.
    wc.ipc.on(X_CHANNELS.openPost, (_event, id: unknown) => this.onOpenPostMessage(xv, id));
    wc.ipc.on(X_CHANNELS.demoPosted, (_event, message: unknown) => this.onDemoPosted(xv, message));
    wc.ipc.on(X_CHANNELS.demoSignedIn, () => this.onDemoSignedIn(xv));
  }

  /**
   * Link rules for a view and for any window X opens from it: x.com, twitter.com
   * and *.twimg.com stay; other http(s) links (t.co included) open in the
   * user's browser; Google and Apple sign-in only from the login view.
   */
  private guardLinks(wc: WebContents, login: boolean): void {
    wc.setWindowOpenHandler(({ url }) => this.onWindowOpen(url, login));
    wc.on('will-navigate', (event) => this.guardNavigation(event, event.url, login));
    wc.on('will-redirect', (event) => {
      if (event.isMainFrame) this.guardNavigation(event, event.url, login);
    });
    wc.on('did-create-window', (child) => this.guardLinks(child.webContents, login));
  }

  private guardNavigation(event: { preventDefault(): void }, url: string, login: boolean): void {
    // Demo pages never navigate: nothing in demo mode may reach the network.
    if (this.demo) {
      event.preventDefault();
      return;
    }
    const decision = decideLink(url, { login });
    if (decision === 'allow') return;
    event.preventDefault();
    if (decision === 'external') void shell.openExternal(url);
  }

  private onWindowOpen(url: string, login: boolean): Electron.WindowOpenHandlerResponse {
    if (this.demo) return { action: 'deny' };
    const decision = decideLink(url, { login });
    if (decision === 'external') void shell.openExternal(url);
    if (decision !== 'allow') return { action: 'deny' };
    return {
      action: 'allow',
      overrideBrowserWindowOptions: {
        ...(this.win.isDestroyed() ? {} : { parent: this.win }),
        width: 600,
        height: 760,
        autoHideMenuBar: true,
        backgroundColor: '#FFFFFF',
        webPreferences: {
          partition: PARTITION,
          preload: this.options.preloadPath,
          contextIsolation: true,
          sandbox: true,
          nodeIntegration: false,
          spellcheck: false,
        },
      },
    };
  }

  private onNavigated(xv: XView, url: string): void {
    this.setStatus(xv, { url: statusUrl(url) });
    // A column (or the reader) sent to X's sign-in or landing page: the session is probably gone.
    if (!this.demo && (xv.role === 'column' || xv.role === 'reader') && isSignedOutPage(url)) void this.checkSession(true);
  }

  private onDomReady(xv: XView): void {
    if (xv.wc.isDestroyed()) return;
    // Chromium zooms per site, so every x.com view shares this (Settings > Density).
    if (xv.wc.getZoomFactor() !== this.zoom) xv.wc.setZoomFactor(this.zoom);
    if (xv.role === 'column') {
      void xv.wc.insertCSS(PICK_CSS + COLUMN_CSS).catch(() => undefined);
      this.sendPicked(xv);
    } else if (xv.role === 'insert' && !this.demo) {
      void this.run(xv, dom.DISABLE_WINDOW_CLOSE, 'main');
    }
  }

  private onLoaded(xv: XView): void {
    if (xv.status.state !== 'error') this.setStatus(xv, { state: 'live' });
    if (this.demo) {
      if (xv.role === 'column') this.onDemoColumnLoaded(xv);
      return;
    }
    const url = xv.wc.getURL();
    if (!isXPage(url)) return;
    if (xv.role === 'column' && xv.column?.kind === 'following' && /^\/home\/?$/.test(new URL(url).pathname)) {
      void this.selectFollowingTab(xv, xv.loads);
    }
    if (this.wantsAccount()) void this.readAccountFrom(xv);
  }

  /**
   * The only click Kotodama makes in a column, and only to set the column up:
   * X opens x.com/home on "For you", so a Following column picks X's
   * Following tab, once per page load.
   */
  private async selectFollowingTab(xv: XView, load: number): Promise<void> {
    const end = Date.now() + FOLLOWING_TAB_MS;
    while (Date.now() < end && xv.loads === load && this.views.get(xv.id) === xv) {
      const result = await this.run<string>(xv, dom.SELECT_FOLLOWING_TAB);
      if (result === 'done' || result === 'clicked') return;
      await sleep(400);
    }
  }

  private columnKey(column: Column): string | null {
    const url = columnUrl(column);
    return url ? `${this.demo ? 'demo' : 'x'} ${column.kind} ${url}` : null;
  }

  private loadColumn(xv: XView): void {
    const column = xv.column;
    if (!column) return;
    if (this.demo) {
      const page = demoColumnPage(column, Date.now());
      this.load(xv, this.demoUrl('column.html', { kind: column.kind }, encodeDemoPage(page)));
      return;
    }
    const url = columnUrl(column);
    if (url) this.load(xv, url);
  }

  private sendPicked(xv: XView): void {
    if (!xv.wc.isDestroyed()) xv.wc.send(X_CHANNELS.picked, this.picked);
  }

  private load(xv: XView, url: string): void {
    if (xv.wc.isDestroyed()) return;
    // Failures show up in the view's status (did-fail-load).
    xv.wc.loadURL(url).catch(() => undefined);
  }

  private setStatus(xv: XView, patch: Partial<Omit<ViewStatus, 'id'>>): void {
    const next: ViewStatus = { ...xv.status, ...patch };
    if (next.error === undefined) delete next.error;
    if (next.url === undefined) delete next.url;
    const before = xv.status;
    if (before.state === next.state && before.url === next.url && before.seen === next.seen && before.error === next.error) return;
    xv.status = next;
    if (this.views.get(xv.id) === xv) this.queueViews();
  }

  private queueViews(): void {
    if (this.viewsTimer || this.disposed) return;
    this.viewsTimer = this.later(VIEWS_EVENT_MS, () => {
      this.viewsTimer = null;
      this.events.views(this.getViews());
    });
  }

  // ------------------------------------------------------------------ capture

  private onCaptured(xv: XView, operation: string, json: unknown): void {
    if (this.disposed || this.views.get(xv.id) !== xv) return;
    if (CREATE_OPERATIONS.has(operation)) {
      // The user pressed Reply in X itself, and X confirmed the new post.
      const reply = parseCreateTweet(json);
      if (reply?.inReplyTo) this.events.replyPosted({ inReplyTo: reply.inReplyTo.id, reply });
      return;
    }
    const { posts, users } = parseResponse(json);
    this.noteUsers(users);
    if (this.state.status !== 'signed-in') return;
    if (operation === 'TweetDetail') {
      const focal = this.readerFocal;
      if (xv.role !== 'reader' || !focal || this.readerDelivered === focal) return;
      const conversation = conversationFrom(posts, focal);
      if (!conversation) return;
      this.readerDelivered = focal;
      this.events.conversation(tagConversation(conversation));
      return;
    }
    const source = sourceOf(xv);
    if (!source || !timelineCountsFor(source.kind, operation) || !posts.length) return;
    const tagged = posts.map((p) => ({ ...p, sources: [source] }));
    this.noteSeen(xv, tagged.map((p) => p.id));
    this.events.posts(tagged, source);
  }

  private noteSeen(xv: XView, ids: string[]): void {
    let fresh = 0;
    for (const id of ids) {
      if (xv.seen.has(id)) continue;
      xv.seen.add(id);
      fresh++;
    }
    if (xv.seen.size > MAX_SEEN_IDS) {
      let drop = xv.seen.size - MAX_SEEN_IDS / 2;
      for (const id of xv.seen) {
        if (drop-- <= 0) break;
        xv.seen.delete(id);
      }
    }
    if (fresh) this.setStatus(xv, { seen: xv.status.seen + fresh });
  }

  private onOpenPostMessage(xv: XView, raw: unknown): void {
    const id = cleanId(raw);
    if (xv.role !== 'column' || !id || !this.picked.includes(id)) return;
    // The button and R can both fire for one press; one open is enough.
    const now = Date.now();
    if (this.lastOpen.id === id && now - this.lastOpen.at < 800) return;
    this.lastOpen = { id, at: now };
    this.events.openPost(id);
  }

  // ------------------------------------------------------------------ insert

  private async waitFor(xv: XView, code: string, timeoutMs: number, alive: () => boolean): Promise<boolean> {
    const end = Date.now() + timeoutMs;
    while (alive() && Date.now() < end) {
      if (await this.run<boolean>(xv, code)) return alive();
      await sleep(POLL_MS);
    }
    return false;
  }

  /** The intent fills the box itself; an intent that left it empty counts as not working. */
  private async waitForText(xv: XView, alive: () => boolean): Promise<boolean> {
    const end = Date.now() + TEXT_SETTLE_MS;
    while (alive() && Date.now() < end) {
      const text = await this.run<string>(xv, dom.COMPOSER_TEXT);
      if (typeof text === 'string' && text.trim()) return alive();
      await sleep(POLL_MS);
    }
    return false;
  }

  /**
   * The fallback: focus the post page's reply box (one click on the text box
   * itself, nothing else), then put the text in with insertText. No key is
   * pressed, so nothing can submit it.
   */
  private async typeIntoReplyBox(xv: XView, text: string, alive: () => boolean): Promise<boolean> {
    if (!alive() || !(await this.run<boolean>(xv, dom.FOCUS_REPLY_BOX)) || !alive()) return false;
    xv.wc.focus();
    try {
      await xv.wc.insertText(text);
    } catch {
      return false;
    }
    const end = Date.now() + TEXT_SETTLE_MS;
    while (alive() && Date.now() < end) {
      const now = await this.run<string>(xv, dom.COMPOSER_TEXT);
      if (typeof now === 'string' && holdsDraft(now, text)) return alive();
      await sleep(POLL_MS);
    }
    return false;
  }

  // ------------------------------------------------------------------ demo

  /** resources/demo, found the same way main/index.ts finds resources/. */
  private demoUrl(name: string, query: Record<string, string> = {}, hash = ''): string {
    const url = pathToFileURL(demoFile(name));
    for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
    if (hash) url.hash = hash;
    return url.toString();
  }

  private onDemoColumnLoaded(xv: XView): void {
    const column = xv.column;
    if (!column) return;
    const now = Date.now();
    this.noteSeen(xv, demoColumnPage(column, now).cards.map((card) => card.id));
    const captured = demoCapture(column, now);
    if (captured.length) this.events.posts(captured, { kind: column.kind, columnId: column.id });
  }

  /** The user pressed Reply on the demo composer: answer the way X's CreateTweet would. */
  private onDemoPosted(xv: XView, message: unknown): void {
    const target = this.insertTarget;
    if (!this.demo || xv.role !== 'insert' || !target || target.posted) return;
    target.posted = true;
    const typed = (message as Partial<DemoPostedMessage> | null)?.text;
    const reply = demoReply(target.post, typeof typed === 'string' && typed.trim() ? typed : target.text, Date.now());
    this.events.replyPosted({ inReplyTo: target.post.id, reply });
  }

  /** The user pressed Next on the demo sign-in page. */
  private onDemoSignedIn(xv: XView): void {
    if (!this.demo || xv.role !== 'login' || this.state.status === 'signed-in') return;
    this.accountId = DEMO_ACCOUNT.id;
    this.account = { account: { ...DEMO_ACCOUNT }, rank: ACCOUNT_RANK.graphql };
    this.commit({ status: 'signed-in', account: { ...DEMO_ACCOUNT }, checkedAt: new Date().toISOString() }, true);
  }

  // ------------------------------------------------------------------ plumbing

  private closed(): boolean {
    return this.disposed || this.win.isDestroyed();
  }

  /** Run a script in a view: Kotodama's isolated world by default. Null on any failure. */
  private async run<T>(xv: XView, code: string, world: 'isolated' | 'main' = 'isolated'): Promise<T | null> {
    if (xv.wc.isDestroyed()) return null;
    try {
      const pending =
        world === 'main' ? xv.wc.executeJavaScript(code) : xv.wc.executeJavaScriptInIsolatedWorld(dom.KD_WORLD, [{ code }]);
      return ((await withTimeout(pending, SCRIPT_TIMEOUT_MS)) ?? null) as T | null;
    } catch {
      return null;
    }
  }

  private later(ms: number, fn: () => void): NodeJS.Timeout {
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      if (!this.disposed) fn();
    }, ms);
    this.timers.add(timer);
    return timer;
  }

  private cancel(timer: NodeJS.Timeout | null): null {
    if (timer) {
      clearTimeout(timer);
      this.timers.delete(timer);
    }
    return null;
  }
}

function columnViewId(columnId: string): string {
  return `col:${columnId}`;
}

/** Ids the renderer may place: 'login', 'insert', 'col:<columnId>'. The reader never shows. */
function isPlaceable(id: unknown): id is ViewId {
  return typeof id === 'string' && (id === 'login' || id === 'insert' || /^col:[\w-]{1,100}$/.test(id));
}

function toBounds(rect: Rect): Electron.Rectangle | null {
  const values = [rect?.x, rect?.y, rect?.width, rect?.height];
  if (!values.every((v) => typeof v === 'number' && Number.isFinite(v))) return null;
  const width = Math.round(rect.width);
  const height = Math.round(rect.height);
  if (width <= 0 || height <= 0) return null;
  return { x: Math.round(rect.x), y: Math.round(rect.y), width, height };
}

function sourceOf(xv: XView): SourceRef | null {
  if (xv.role === 'column' && xv.column) return { kind: xv.column.kind, columnId: xv.column.id };
  if (xv.role === 'reader') return { kind: 'post' };
  return null;
}

function tagConversation(c: Conversation): Conversation {
  const tag = (p: Post): Post => ({ ...p, sources: [{ kind: 'post' }] });
  return { ...c, focal: tag(c.focal), ancestors: c.ancestors.map(tag), authorThread: c.authorThread.map(tag) };
}

/** The box holds the draft: its first words, ignoring how whitespace was laid out. */
function holdsDraft(box: string, draft: string): boolean {
  const norm = (s: string) => s.replace(/\s+/g, ' ').trim();
  const want = norm(draft).slice(0, 24);
  return want.length > 0 && norm(box).includes(want);
}

/** The URL a view's status shows: demo pages without their data, nothing over 2 KB. */
function statusUrl(raw: string): string {
  if (raw.startsWith('file:')) return raw.replace(/[?#].*$/, '');
  return raw.length > 2048 ? raw.slice(0, 2048) : raw;
}

function loadError(code: number, description: string): string {
  switch (code) {
    case -106:
      return 'No internet connection.';
    case -105:
    case -137:
      return "Couldn't reach x.com. Check your connection.";
    case -7:
    case -118:
      return 'x.com took too long to answer.';
    case -21:
      return 'The network changed while x.com was loading. Refresh to try again.';
    default:
      return `x.com didn't load (${description || code}).`;
  }
}

function demoFile(name: string): string {
  // KOTODAMA_RESOURCES is set by scripts/shots.cjs, whose build lives outside the app folder.
  const fromEnv = process.env.KOTODAMA_RESOURCES;
  if (fromEnv) return join(fromEnv, 'demo', name);
  const packaged = join(process.resourcesPath, 'resources', 'demo', name);
  return existsSync(packaged) ? packaged : join(app.getAppPath(), 'resources', 'demo', name);
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      () => {
        clearTimeout(timer);
        resolve(null);
      },
    );
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
