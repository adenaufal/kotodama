import { describe, expect, it } from 'vitest';
import {
  ACCOUNT_RANK,
  accountFromAuthor,
  accountFromPage,
  accountIdFromTwid,
  isXCookieDomain,
  nextStatus,
  parseSavedAccount,
  sameAccount,
  shouldReplace,
} from './session';

describe('accountIdFromTwid', () => {
  it('reads the user id in every form X writes it', () => {
    expect(accountIdFromTwid('u%3D1690000000000000001')).toBe('1690000000000000001');
    expect(accountIdFromTwid('"u=1690000000000000001"')).toBe('1690000000000000001');
    expect(accountIdFromTwid('u=42')).toBe('42');
  });

  it('rejects anything else', () => {
    expect(accountIdFromTwid('u%3Dabc')).toBeUndefined();
    expect(accountIdFromTwid('x=42')).toBeUndefined();
    expect(accountIdFromTwid('u%3D42%ZZ')).toBeUndefined();
    expect(accountIdFromTwid('')).toBeUndefined();
    expect(accountIdFromTwid(undefined)).toBeUndefined();
  });
});

describe('isXCookieDomain', () => {
  it('matches x.com and its subdomains only', () => {
    expect(isXCookieDomain('.x.com')).toBe(true);
    expect(isXCookieDomain('x.com')).toBe(true);
    expect(isXCookieDomain('api.x.com')).toBe(true);
    expect(isXCookieDomain('.twitter.com')).toBe(false);
    expect(isXCookieDomain('evilx.com')).toBe(false);
    expect(isXCookieDomain('x.com.evil.example')).toBe(false);
    expect(isXCookieDomain(undefined)).toBe(false);
  });
});

describe('nextStatus', () => {
  it('is signed in whenever auth_token is there', () => {
    for (const prev of ['unknown', 'signed-out', 'signed-in', 'expired'] as const) {
      expect(nextStatus(prev, { auth: true, twid: false })).toBe('signed-in');
    }
  });

  it('calls a lost session expired', () => {
    expect(nextStatus('signed-in', { auth: false, twid: false })).toBe('expired');
    expect(nextStatus('expired', { auth: false, twid: false })).toBe('expired');
    // A leftover twid at start: this PC was signed in before.
    expect(nextStatus('unknown', { auth: false, twid: true })).toBe('expired');
  });

  it('is signed out when there was never a session', () => {
    expect(nextStatus('unknown', { auth: false, twid: false })).toBe('signed-out');
    expect(nextStatus('signed-out', { auth: false, twid: false })).toBe('signed-out');
  });
});

describe('account sources', () => {
  const ade = { id: '1690000000000000001', handle: 'adenaufal', name: 'Ade' };

  it('prefers GraphQL over the page state over the DOM, and fresh over stale at the same rank', () => {
    expect(ACCOUNT_RANK.graphql).toBeGreaterThan(ACCOUNT_RANK.state);
    expect(ACCOUNT_RANK.state).toBeGreaterThan(ACCOUNT_RANK.dom);
    expect(shouldReplace(null, ade, 'dom')).toBe(true);
    expect(shouldReplace({ account: ade, rank: ACCOUNT_RANK.state }, ade, 'dom')).toBe(false);
    expect(shouldReplace({ account: ade, rank: ACCOUNT_RANK.state }, ade, 'state')).toBe(true);
    expect(shouldReplace({ account: ade, rank: ACCOUNT_RANK.graphql }, ade, 'state')).toBe(false);
    expect(shouldReplace({ account: { ...ade, id: '1' }, rank: ACCOUNT_RANK.graphql }, ade, 'dom')).toBe(true);
  });

  it('compares accounts field by field', () => {
    expect(sameAccount(ade, { ...ade })).toBe(true);
    expect(sameAccount(ade, { ...ade, name: 'Ade N.' })).toBe(false);
    expect(sameAccount(undefined, undefined)).toBe(true);
    expect(sameAccount(ade, undefined)).toBe(false);
  });

  it('turns an author into an account', () => {
    expect(accountFromAuthor({ ...ade, avatar: 'https://pbs.twimg.com/profile_images/1/a.jpg', verified: false, followers: 3 })).toEqual({
      ...ade,
      avatar: 'https://pbs.twimg.com/profile_images/1/a.jpg',
    });
  });
});

describe('accountFromPage', () => {
  const id = '1690000000000000001';

  it('sanitizes what a page script returned', () => {
    expect(accountFromPage({ id, handle: 'adenaufal', name: '  Ade\u202E ', avatar: 'https://pbs.twimg.com/profile_images/1/a_normal.jpg' }, id)).toEqual({
      id,
      handle: 'adenaufal',
      name: 'Ade',
      avatar: 'https://pbs.twimg.com/profile_images/1/a_normal.jpg',
    });
  });

  it('drops an avatar off X’s hosts and falls back to the handle for a name', () => {
    expect(accountFromPage({ handle: 'adenaufal', avatar: 'https://images.example.net/a.png' }, id)).toEqual({ id, handle: 'adenaufal', name: 'adenaufal' });
  });

  it('refuses someone else, or no handle', () => {
    expect(accountFromPage({ id: '2', handle: 'someone' }, id)).toBeNull();
    expect(accountFromPage({ id, handle: 'not a handle' }, id)).toBeNull();
    expect(accountFromPage({ id }, id)).toBeNull();
    expect(accountFromPage(null, id)).toBeNull();
    expect(accountFromPage(['adenaufal'], id)).toBeNull();
  });
});

describe('parseSavedAccount', () => {
  it('reads back what XHost saved', () => {
    expect(parseSavedAccount({ id: '7', handle: 'adenaufal', name: 'Ade', rank: 3 })).toEqual({ account: { id: '7', handle: 'adenaufal', name: 'Ade' }, rank: 3 });
  });

  it('clamps the rank and rejects junk', () => {
    expect(parseSavedAccount({ id: '7', handle: 'adenaufal', rank: 99 })?.rank).toBe(ACCOUNT_RANK.graphql);
    expect(parseSavedAccount({ id: '7', handle: 'adenaufal', rank: 'x' })?.rank).toBe(0);
    expect(parseSavedAccount({ handle: 'adenaufal' })).toBeNull();
    expect(parseSavedAccount('{"id":"7"}')).toBeNull();
  });
});
