// Deck column helpers shared by Deck, its Add column dialog and onboarding's
// sources step. Parsing follows the x.com module's columnUrl (main/x/urls.ts),
// so whatever passes here loads a real x.com page.

import type { IconName } from '@/components/Icon';
import type { Column } from '@shared/types';

export type ColumnKind = Column['kind'];

export const KIND_ICON: Record<ColumnKind, IconName> = {
  'for-you': 'home',
  following: 'users',
  mentions: 'at',
  list: 'list',
  search: 'search',
  profile: 'user',
};

/** Titles of the kinds that need no input. */
export const FIXED_TITLES: Partial<Record<ColumnKind, string>> = {
  'for-you': 'For You',
  following: 'Following',
  mentions: 'Mentions',
};

/** A list id from a pasted list link (x.com/i/lists/123…) or the bare number. */
export function parseListId(raw: string): string | null {
  return /(?:^|\/lists\/)(\d{1,25})(?:[/?#]|$)/.exec(raw.trim())?.[1] ?? null;
}

// First path segments of x.com pages that are not profiles.
const NOT_PROFILES = new Set(['i', 'home', 'explore', 'notifications', 'messages', 'search', 'settings', 'compose', 'login', 'logout', 'signup', 'intent', 'hashtag', 'tos', 'privacy']);

/** A handle from "@handle", "handle" or a pasted profile link. */
export function parseHandle(raw: string): string | null {
  const s = raw.trim();
  const fromUrl = /^(?:https?:\/\/)?(?:www\.)?(?:x|twitter)\.com\/([A-Za-z0-9_]{1,20})(?:[/?#]|$)/i.exec(s)?.[1];
  const handle = /^@?([A-Za-z0-9_]{1,20})$/.exec(fromUrl ?? s)?.[1];
  return handle && !NOT_PROFILES.has(handle.toLowerCase()) ? handle : null;
}

/** The column's heading: searches show their query in quotes, as on the prototype. */
export function columnHeading(c: Pick<Column, 'kind' | 'title'>): string {
  return c.kind === 'search' ? `"${c.title}"` : c.title;
}

/** The meta line under a column's heading. */
export function columnSubtitle(c: Column, handle?: string): string {
  switch (c.kind) {
    case 'for-you':
      return handle ? `@${handle}` : 'What X recommends';
    case 'following':
      return 'Accounts you follow';
    case 'mentions':
      return 'Replies and tags';
    case 'list':
      return 'List';
    case 'search':
      return 'Latest';
    case 'profile': {
      const at = c.param ? `@${c.param.replace(/^@/, '')}` : '';
      return at && at.toLowerCase() !== c.title.toLowerCase() ? at : 'Posts';
    }
  }
}

/** True when a column for the same page is already open. */
export function isOpen(columns: Column[], kind: ColumnKind, param?: string): boolean {
  const p = (param ?? '').toLowerCase();
  return columns.some((c) => c.kind === kind && (FIXED_TITLES[kind] !== undefined || (c.param ?? '').toLowerCase() === p));
}
