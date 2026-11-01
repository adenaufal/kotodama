// URL rules for the x.com views: what each column loads, where links may go,
// which responses capture reads, and the user agent the partition sends.
// Pure functions, unit-tested.

import type { Column, SourceKind } from '@shared/types';
import { cleanHandle, cleanId } from './sanitize';

export const X_ORIGIN = 'https://x.com';
export const LOGIN_URL = `${X_ORIGIN}/i/flow/login`;

function isXHost(host: string): boolean {
  return host === 'x.com' || host.endsWith('.x.com') || host === 'twitter.com' || host.endsWith('.twitter.com');
}

function isTwimgHost(host: string): boolean {
  return host === 'twimg.com' || host.endsWith('.twimg.com');
}

/** Google and Apple sign-in may open only inside the login view. */
const LOGIN_ONLY_HOSTS = new Set(['accounts.google.com', 'appleid.apple.com']);

/**
 * What a view does with a navigation or a new window:
 * - 'allow': x.com, twitter.com and their subdomains, *.twimg.com (plus the
 *   Google/Apple sign-in hosts, in the login view only);
 * - 'external': any other http(s) URL, t.co included, goes to the user's browser;
 * - 'deny': everything else.
 */
export type LinkDecision = 'allow' | 'external' | 'deny';

export function decideLink(raw: string, where: { login: boolean }): LinkDecision {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return 'deny';
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return 'deny';
  const host = url.hostname.toLowerCase();
  if (isXHost(host) || isTwimgHost(host)) return 'allow';
  if (LOGIN_ONLY_HOSTS.has(host)) return where.login ? 'allow' : 'deny';
  return 'external';
}

/** An https page on x.com (or twitter.com): where X's web client and its state live. */
export function isXPage(raw: string): boolean {
  try {
    const url = new URL(raw);
    return url.protocol === 'https:' && isXHost(url.hostname.toLowerCase());
  } catch {
    return false;
  }
}

/**
 * The x.com page a column shows, or null when the column's param can't make
 * one (a list without an id, a profile without a handle, an empty search).
 * 'following' loads /home too; XHost then selects the Following tab once.
 */
export function columnUrl(column: Pick<Column, 'kind' | 'param'>): string | null {
  const param = (column.param ?? '').trim();
  switch (column.kind) {
    case 'for-you':
    case 'following':
      return `${X_ORIGIN}/home`;
    case 'mentions':
      return `${X_ORIGIN}/notifications/mentions`;
    case 'list': {
      // A list id, or a pasted list URL.
      const id = cleanId(/(?:^|\/lists\/)(\d{1,25})(?:[/?#]|$)/.exec(param)?.[1]);
      return id ? `${X_ORIGIN}/i/lists/${id}` : null;
    }
    case 'search':
      return param ? `${X_ORIGIN}/search?q=${encodeURIComponent(param.slice(0, 500))}&src=typed_query&f=live` : null;
    case 'profile': {
      // "@handle", "handle", or a pasted profile URL.
      const fromUrl = /^(?:https?:\/\/)?(?:www\.)?(?:x|twitter)\.com\/([A-Za-z0-9_]{1,20})(?:[/?#]|$)/i.exec(param)?.[1];
      const handle = cleanHandle(fromUrl ?? param);
      return handle ? `${X_ORIGIN}/${handle}` : null;
    }
    default:
      return null;
  }
}

/** What a column needs before it can load, for its error line. */
export function columnParamError(kind: Column['kind']): string {
  switch (kind) {
    case 'list':
      return 'This column needs a list id or a list link.';
    case 'search':
      return 'This column needs something to search for.';
    case 'profile':
      return 'This column needs an @handle.';
    default:
      return "This column can't load.";
  }
}

/**
 * The timelines that count as a column's own posts. A column can wander (the
 * user opens a profile or a list inside it); what loads there isn't the
 * column's source. A For You column also counts HomeLatestTimeline, because X
 * remembers the last home tab and may open on Following.
 */
const COLUMN_TIMELINES: Record<Column['kind'], readonly string[]> = {
  'for-you': ['HomeTimeline', 'HomeLatestTimeline'],
  following: ['HomeLatestTimeline'],
  mentions: ['NotificationsTimeline'],
  list: ['ListLatestTweetsTimeline'],
  search: ['SearchTimeline'],
  profile: ['UserTweets', 'UserTweetsAndReplies'],
};

/** Every timeline operation capture reads. */
export const TIMELINE_OPERATIONS: ReadonlySet<string> = new Set(Object.values(COLUMN_TIMELINES).flat());

export function timelineCountsFor(kind: SourceKind, operation: string): boolean {
  // The reader opens post pages only; a timeline seen there is still something X loaded for it.
  if (kind === 'post') return TIMELINE_OPERATIONS.has(operation);
  return COLUMN_TIMELINES[kind]?.includes(operation) ?? false;
}

/**
 * The post page to open: post.url when it is an x.com/twitter.com status URL
 * for this id, else /i/status/<id>. Null when the id isn't an X id.
 */
export function postPageUrl(post: { id: string; url?: string }): string | null {
  const id = cleanId(post.id);
  if (!id) return null;
  try {
    const url = new URL(post.url ?? '');
    const m = /^\/([A-Za-z0-9_]{1,20})\/status(?:es)?\/(\d{1,25})(?:[/?#]|$)/.exec(url.pathname);
    if (url.protocol === 'https:' && isXHost(url.hostname.toLowerCase()) && m && m[2] === id) {
      return `${X_ORIGIN}/${m[1]}/status/${id}`;
    }
  } catch {
    // fall through
  }
  return `${X_ORIGIN}/i/status/${id}`;
}

/** X's documented Web Intent: X's own reply composer with `text` already in it. */
export function intentUrl(postId: string, text: string): string {
  return `${X_ORIGIN}/intent/post?in_reply_to=${encodeURIComponent(postId)}&text=${encodeURIComponent(text)}`;
}

export function statusIdFromHref(href: string): string | undefined {
  return cleanId(/\/status(?:es)?\/(\d{1,25})(?:[/?#]|$)/.exec(href)?.[1]);
}

const GRAPHQL = /^https:\/\/(?:x\.com|twitter\.com|api\.x\.com|api\.twitter\.com)\/(?:i\/api\/)?graphql\/[A-Za-z0-9_-]+\/([A-Za-z0-9_]+)(?:[?#]|$)/;
const REST_MENTIONS = /^https:\/\/(?:x\.com|twitter\.com)\/i\/api\/2\/notifications\/mentions\.json(?:[?#]|$)/;

/**
 * The operation behind a response X's web client received: "HomeTimeline" for
 * /i/api/graphql/<hash>/HomeTimeline. The older REST mentions endpoint maps to
 * "NotificationsTimeline" (the parser reads both shapes). Null for anything else.
 */
export function captureOperation(url: string): string | null {
  const m = GRAPHQL.exec(url);
  if (m) return m[1];
  return REST_MENTIONS.test(url) ? 'NotificationsTimeline' : null;
}

/** Pages X shows a signed-out visitor. A column landing on one means the session is gone. */
export function isSignedOutPage(raw: string): boolean {
  try {
    const url = new URL(raw);
    if (!isXHost(url.hostname.toLowerCase())) return false;
    const path = url.pathname.replace(/\/+$/, '') || '/';
    return ['/', '/login', '/logout', '/i/flow/login', '/i/flow/signup', '/i/flow/single_sign_on'].includes(path);
  } catch {
    return false;
  }
}

/**
 * Electron's default user agent minus the Electron/… and app-name tokens: a
 * plain Chrome UA, so x.com serves its normal web client. The version is
 * reduced the way Chrome itself reduces it (major.0.0.0).
 * "… (KHTML, like Gecko) Kotodama/0.9.0 Chrome/142.0.7444.59 Electron/45.2.1 Safari/537.36"
 * → "… (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36"
 */
export function plainChromeUserAgent(ua: string): string {
  const m = /^(.*\(KHTML, like Gecko\))\s.*?Chrome\/(\d+)[\d.]*/.exec(ua);
  if (m) return `${m[1]} Chrome/${m[2]}.0.0.0 Safari/537.36`;
  return ua.replace(/\s+Electron\/\S+/g, '');
}
