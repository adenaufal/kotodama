// What the sources step collects, and the Deck columns it turns into on
// "Open Desk". Column ids: 'for-you', 'following', 'mentions', list-<id>,
// search-<n>.

import type { Column } from '@shared/types';

export interface ListSource {
  /** The list's numeric id. */
  id: string;
  name: string;
}

export interface SourcesDraft {
  forYou: boolean;
  following: boolean;
  mentions: boolean;
  listsOn: boolean;
  lists: ListSource[];
  searchOn: boolean;
  searches: string[];
  /** settings.queue.topics */
  topics: string[];
}

/** For You, Following and Mentions start on, as on the prototype; lists, searches and topics come from settings. */
export function initialSources(columns: Column[], topics: string[]): SourcesDraft {
  return {
    forYou: true,
    following: true,
    mentions: true,
    listsOn: true,
    lists: columns.filter((c) => c.kind === 'list' && c.param).map((c) => ({ id: c.param!, name: c.title })),
    searchOn: true,
    searches: columns.filter((c) => c.kind === 'search' && c.param).map((c) => c.param!),
    topics: [...topics],
  };
}

export function buildColumns(d: SourcesDraft): Column[] {
  const columns: Column[] = [];
  if (d.forYou) columns.push({ id: 'for-you', kind: 'for-you', title: 'For You', paused: false });
  if (d.following) columns.push({ id: 'following', kind: 'following', title: 'Following', paused: false });
  if (d.mentions) columns.push({ id: 'mentions', kind: 'mentions', title: 'Mentions', paused: false });
  if (d.listsOn) for (const l of d.lists) columns.push({ id: `list-${l.id}`, kind: 'list', title: l.name, param: l.id, paused: false });
  if (d.searchOn) d.searches.forEach((q, i) => columns.push({ id: `search-${i + 1}`, kind: 'search', title: q, param: q, paused: false }));
  return columns;
}

/** "For You, Following, Mentions, Indie builders ID, “reply tools”" */
export function sourcesSummary(columns: Column[]): string {
  return columns.map((c) => (c.kind === 'search' ? `“${c.title}”` : c.title)).join(', ');
}
