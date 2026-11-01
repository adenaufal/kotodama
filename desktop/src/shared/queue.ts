// Queue facts that main (ranking) and the renderer (Desk tabs, source lines) share.

import type { SourceKind } from './types';

/** Items at or above this score are "Picks". */
export const PICK_SCORE = 20;

/** Where a queued post came from, as the UI says it. */
export const SOURCE_LABELS: Record<SourceKind, string> = {
  'for-you': 'For You',
  following: 'Following',
  mentions: 'Mentions',
  list: 'Lists',
  search: 'Search',
  profile: 'a profile',
  post: 'a post you opened',
};
