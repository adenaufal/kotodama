import { describe, expect, it } from 'vitest';
import type { Column } from '@shared/types';
import { buildColumns, initialSources, sourcesSummary, type SourcesDraft } from './sources';

const draft = (patch: Partial<SourcesDraft> = {}): SourcesDraft => ({
  forYou: true,
  following: true,
  mentions: true,
  listsOn: true,
  lists: [{ id: '1580000000000000000', name: 'Indie builders ID' }],
  searchOn: true,
  searches: ['reply tools', 'lang:id onboarding'],
  topics: ['AI tools'],
  ...patch,
});

describe('buildColumns', () => {
  it('turns every source that is on into a Deck column, in order', () => {
    expect(buildColumns(draft())).toEqual<Column[]>([
      { id: 'for-you', kind: 'for-you', title: 'For You', paused: false },
      { id: 'following', kind: 'following', title: 'Following', paused: false },
      { id: 'mentions', kind: 'mentions', title: 'Mentions', paused: false },
      { id: 'list-1580000000000000000', kind: 'list', title: 'Indie builders ID', param: '1580000000000000000', paused: false },
      { id: 'search-1', kind: 'search', title: 'reply tools', param: 'reply tools', paused: false },
      { id: 'search-2', kind: 'search', title: 'lang:id onboarding', param: 'lang:id onboarding', paused: false },
    ]);
  });

  it('leaves out switched-off sources, keeping their entries out of the columns', () => {
    const ids = buildColumns(draft({ following: false, listsOn: false, searchOn: false })).map((c) => c.id);
    expect(ids).toEqual(['for-you', 'mentions']);
  });
});

describe('sourcesSummary', () => {
  it('lists the column titles, with searches in quotes', () => {
    expect(sourcesSummary(buildColumns(draft({ following: false, searches: ['reply tools'] })))).toBe(
      'For You, Mentions, Indie builders ID, “reply tools”',
    );
  });
});

describe('initialSources', () => {
  it('starts with the three timelines on and keeps lists, searches and topics already in settings', () => {
    const columns: Column[] = [
      { id: 'for-you', kind: 'for-you', title: 'For You', paused: false },
      { id: 'list-1', kind: 'list', title: 'Design systems', param: '1', paused: false },
      { id: 'search-1', kind: 'search', title: 'reply tools', param: 'reply tools', paused: false },
    ];
    const d = initialSources(columns, ['AI tools']);
    expect([d.forYou, d.following, d.mentions]).toEqual([true, true, true]);
    expect(d.lists).toEqual([{ id: '1', name: 'Design systems' }]);
    expect(d.searches).toEqual(['reply tools']);
    expect(d.topics).toEqual(['AI tools']);
  });
});
