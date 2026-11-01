// Who is signed in to X, from X's own cookies in the persist:x partition, and
// how the account's handle, name and avatar are picked. Pure, unit-tested;
// XHost (index.ts) does the cookie reads and page scripts.

import type { Author, XAccount, XSession } from '@shared/types';
import { LIMITS, cleanHandle, cleanId, cleanImageUrl, cleanLine } from './sanitize';

/** The partition every x.com view uses. Its cookies are the user's X session. */
export const PARTITION = 'persist:x';
/** Signed in = X's auth_token cookie exists for x.com. */
export const AUTH_COOKIE = 'auth_token';
/** "u%3D<user id>": whose session it is. */
export const ID_COOKIE = 'twid';

/** The user id in a twid cookie value: "u%3D123", "\"u=123\"" or "u=123". */
export function accountIdFromTwid(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  let s = value.trim().replace(/^"(.*)"$/, '$1');
  try {
    s = decodeURIComponent(s);
  } catch {
    // keep it as it is
  }
  return cleanId(/^u=(\d{1,25})$/.exec(s)?.[1]);
}

/** True for a cookie on x.com or a subdomain (".x.com", "api.x.com"). */
export function isXCookieDomain(domain: unknown): boolean {
  return typeof domain === 'string' && /(?:^|\.)x\.com$/i.test(domain.replace(/^\./, ''));
}

/**
 * The next status from what the cookie jar holds now. Losing auth_token after
 * being signed in is 'expired'. Without auth_token, a leftover twid means this
 * PC was signed in before, so that counts as expired too.
 */
export function nextStatus(prev: XSession['status'], jar: { auth: boolean; twid: boolean }): XSession['status'] {
  if (jar.auth) return 'signed-in';
  if (prev === 'signed-in' || prev === 'expired') return 'expired';
  return jar.twid ? 'expired' : 'signed-out';
}

/**
 * Where the account's profile came from. Higher wins: user objects in X's own
 * GraphQL responses, then window.__INITIAL_STATE__, then the page's DOM.
 */
export type AccountSource = 'saved' | 'dom' | 'state' | 'graphql';
export const ACCOUNT_RANK: Record<AccountSource, number> = { saved: 0, dom: 1, state: 2, graphql: 3 };

export interface RankedAccount {
  account: XAccount;
  rank: number;
}

/** Whether `next` (from `source`) should replace what we have. Equal rank: fresher wins. */
export function shouldReplace(current: RankedAccount | null, next: XAccount, source: AccountSource): boolean {
  if (!current || current.account.id !== next.id) return true;
  return ACCOUNT_RANK[source] >= current.rank;
}

export function sameAccount(a: XAccount | undefined, b: XAccount | undefined): boolean {
  if (!a || !b) return a === b;
  return a.id === b.id && a.handle === b.handle && a.name === b.name && a.avatar === b.avatar;
}

export function accountFromAuthor(author: Author): XAccount {
  return compact({ id: author.id, handle: author.handle, name: author.name, avatar: author.avatar });
}

/**
 * What the __INITIAL_STATE__ or DOM scripts returned, sanitized into an account
 * for `id`. Null when it names someone else or has no usable handle.
 */
export function accountFromPage(raw: unknown, id: string): XAccount | null {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  const pageId = cleanId(o.id);
  if (pageId && pageId !== id) return null;
  const handle = cleanHandle(o.handle);
  if (!handle || !cleanId(id)) return null;
  return compact({
    id,
    handle,
    name: cleanLine(o.name, LIMITS.name) || handle,
    avatar: cleanImageUrl(o.avatar),
  });
}

/** The account file XHost keeps beside the app data, read back. */
export function parseSavedAccount(raw: unknown): RankedAccount | null {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  const id = cleanId(o.id);
  const account = id ? accountFromPage(o, id) : null;
  if (!account) return null;
  const rank = typeof o.rank === 'number' && Number.isInteger(o.rank) ? Math.min(Math.max(o.rank, 0), ACCOUNT_RANK.graphql) : 0;
  return { account, rank };
}

function compact<T extends object>(o: T): T {
  for (const key of Object.keys(o) as (keyof T)[]) if (o[key] === undefined) delete o[key];
  return o;
}
