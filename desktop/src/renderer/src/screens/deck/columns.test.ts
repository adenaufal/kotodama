import { describe, expect, it } from 'vitest';
import type { Column } from '@shared/types';
import { columnHeading, columnSubtitle, isOpen, parseHandle, parseListId } from './columns';

const col = (c: Partial<Column> & Pick<Column, 'kind' | 'title'>): Column => ({ id: 'c', paused: false, ...c });

describe('parseListId', () => {
  it('takes a bare number or a pasted list link', () => {
    expect(parseListId('1580000000000000000')).toBe('1580000000000000000');
    expect(parseListId('  https://x.com/i/lists/1580000000000000000 ')).toBe('1580000000000000000');
    expect(parseListId('x.com/i/lists/158/members')).toBe('158');
    expect(parseListId('https://twitter.com/i/lists/42?s=20')).toBe('42');
  });

  it('rejects anything that is not a list', () => {
    expect(parseListId('')).toBeNull();
    expect(parseListId('Indie builders ID')).toBeNull();
    expect(parseListId('https://x.com/rarabuilds')).toBeNull();
    expect(parseListId('https://x.com/rarabuilds/status/1985099000000000001')).toBeNull();
  });
});

describe('parseHandle', () => {
  it('takes @handle, handle or a profile link', () => {
    expect(parseHandle('@rarabuilds')).toBe('rarabuilds');
    expect(parseHandle('zhafir_dev')).toBe('zhafir_dev');
    expect(parseHandle('https://x.com/rarabuilds/status/1')).toBe('rarabuilds');
    expect(parseHandle('twitter.com/SekarAyu')).toBe('SekarAyu');
  });

  it('rejects text that is not a handle, and x.com pages that are not profiles', () => {
    expect(parseHandle('')).toBeNull();
    expect(parseHandle('rara builds')).toBeNull();
    expect(parseHandle('@rara-builds')).toBeNull();
    expect(parseHandle('https://x.com/i/lists/158')).toBeNull();
    expect(parseHandle('x.com/home')).toBeNull();
  });
});

describe('column labels', () => {
  it('quotes searches in the heading', () => {
    expect(columnHeading(col({ kind: 'search', title: 'reply tools' }))).toBe('"reply tools"');
    expect(columnHeading(col({ kind: 'list', title: 'Indie builders ID' }))).toBe('Indie builders ID');
  });

  it('shows the account under For You once signed in', () => {
    expect(columnSubtitle(col({ kind: 'for-you', title: 'For You' }), 'adenaufal')).toBe('@adenaufal');
    expect(columnSubtitle(col({ kind: 'for-you', title: 'For You' }))).toBe('What X recommends');
    expect(columnSubtitle(col({ kind: 'search', title: 'reply tools' }))).toBe('Latest');
  });

  it('shows a profile’s handle unless the title already is it', () => {
    expect(columnSubtitle(col({ kind: 'profile', title: 'Your profile', param: 'adenaufal' }))).toBe('@adenaufal');
    expect(columnSubtitle(col({ kind: 'profile', title: '@rarabuilds', param: 'rarabuilds' }))).toBe('Posts');
  });
});

describe('isOpen', () => {
  const columns = [
    col({ kind: 'for-you', title: 'For You' }),
    col({ kind: 'search', title: 'reply tools', param: 'reply tools' }),
    col({ kind: 'profile', title: '@rarabuilds', param: 'rarabuilds' }),
  ];

  it('matches fixed kinds by kind, and the rest by their input, ignoring case', () => {
    expect(isOpen(columns, 'for-you')).toBe(true);
    expect(isOpen(columns, 'mentions')).toBe(false);
    expect(isOpen(columns, 'search', 'Reply Tools')).toBe(true);
    expect(isOpen(columns, 'search', 'reply guys')).toBe(false);
    expect(isOpen(columns, 'profile', 'RaraBuilds')).toBe(true);
  });
});
