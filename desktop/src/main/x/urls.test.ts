import { describe, expect, it } from 'vitest';
import {
  LOGIN_URL,
  captureOperation,
  columnParamError,
  columnUrl,
  decideLink,
  intentUrl,
  isSignedOutPage,
  isXPage,
  plainChromeUserAgent,
  postPageUrl,
  statusIdFromHref,
  timelineCountsFor,
} from './urls';

describe('decideLink', () => {
  const view = { login: false };
  const login = { login: true };

  it('keeps x.com, twitter.com and twimg.com inside the app', () => {
    expect(decideLink('https://x.com/home', view)).toBe('allow');
    expect(decideLink('https://mobile.twitter.com/i/flow/login', view)).toBe('allow');
    expect(decideLink('https://pbs.twimg.com/media/a.jpg', view)).toBe('allow');
    expect(decideLink('https://X.COM/rarabuilds', view)).toBe('allow');
  });

  it('sends other web links, t.co included, to the browser', () => {
    expect(decideLink('https://t.co/abc123', view)).toBe('external');
    expect(decideLink('https://lukman.id/notes', view)).toBe('external');
    expect(decideLink('http://example.com', view)).toBe('external');
    expect(decideLink('https://x.com.evil.example/home', view)).toBe('external');
    expect(decideLink('https://evilx.com/', view)).toBe('external');
  });

  it('lets Google and Apple sign-in open only from the login view', () => {
    expect(decideLink('https://accounts.google.com/o/oauth2/auth', view)).toBe('deny');
    expect(decideLink('https://accounts.google.com/o/oauth2/auth', login)).toBe('allow');
    expect(decideLink('https://appleid.apple.com/auth/authorize', view)).toBe('deny');
    expect(decideLink('https://appleid.apple.com/auth/authorize', login)).toBe('allow');
  });

  it('denies everything that is not http(s)', () => {
    expect(decideLink('javascript:alert(1)', view)).toBe('deny');
    expect(decideLink('file:///C:/Windows/notepad.exe', view)).toBe('deny');
    expect(decideLink('ms-settings:privacy', view)).toBe('deny');
    expect(decideLink('not a url', view)).toBe('deny');
  });
});

describe('isXPage', () => {
  it('is true for https x.com pages only', () => {
    expect(isXPage('https://x.com/home')).toBe(true);
    expect(isXPage('https://twitter.com/home')).toBe(true);
    expect(isXPage('http://x.com/home')).toBe(false);
    expect(isXPage('https://pbs.twimg.com/a.jpg')).toBe(false);
    expect(isXPage('file:///C:/demo/column.html')).toBe(false);
    expect(isXPage('about:blank')).toBe(false);
  });
});

describe('columnUrl', () => {
  it('maps each kind to its x.com page', () => {
    expect(columnUrl({ kind: 'for-you' })).toBe('https://x.com/home');
    expect(columnUrl({ kind: 'following' })).toBe('https://x.com/home');
    expect(columnUrl({ kind: 'mentions' })).toBe('https://x.com/notifications/mentions');
    expect(columnUrl({ kind: 'list', param: '1580000000000000000' })).toBe('https://x.com/i/lists/1580000000000000000');
    expect(columnUrl({ kind: 'search', param: 'reply tools' })).toBe('https://x.com/search?q=reply%20tools&src=typed_query&f=live');
    expect(columnUrl({ kind: 'profile', param: 'rarabuilds' })).toBe('https://x.com/rarabuilds');
  });

  it('accepts pasted links and @handles', () => {
    expect(columnUrl({ kind: 'list', param: 'https://x.com/i/lists/123456/members' })).toBe('https://x.com/i/lists/123456');
    expect(columnUrl({ kind: 'profile', param: '@dimasarya_' })).toBe('https://x.com/dimasarya_');
    expect(columnUrl({ kind: 'profile', param: 'https://twitter.com/nadiaputri?s=20' })).toBe('https://x.com/nadiaputri');
  });

  it('encodes search text', () => {
    expect(columnUrl({ kind: 'search', param: 'from:rarabuilds "reply" #ai & more' })).toBe(
      'https://x.com/search?q=from%3Ararabuilds%20%22reply%22%20%23ai%20%26%20more&src=typed_query&f=live',
    );
  });

  it('is null when the param cannot make a page', () => {
    expect(columnUrl({ kind: 'list' })).toBeNull();
    expect(columnUrl({ kind: 'list', param: 'indie builders' })).toBeNull();
    expect(columnUrl({ kind: 'search', param: '   ' })).toBeNull();
    expect(columnUrl({ kind: 'profile', param: 'not a handle!' })).toBeNull();
    expect(columnUrl({ kind: 'profile', param: 'https://example.com/rarabuilds' })).toBeNull();
  });

  it('says what a column is missing', () => {
    expect(columnParamError('list')).toMatch(/list/);
    expect(columnParamError('profile')).toMatch(/@handle/);
  });
});

describe('timelineCountsFor', () => {
  it('counts only the timelines a column is for', () => {
    expect(timelineCountsFor('for-you', 'HomeTimeline')).toBe(true);
    expect(timelineCountsFor('for-you', 'HomeLatestTimeline')).toBe(true);
    expect(timelineCountsFor('following', 'HomeLatestTimeline')).toBe(true);
    expect(timelineCountsFor('following', 'HomeTimeline')).toBe(false);
    expect(timelineCountsFor('mentions', 'NotificationsTimeline')).toBe(true);
    expect(timelineCountsFor('list', 'ListLatestTweetsTimeline')).toBe(true);
    expect(timelineCountsFor('search', 'SearchTimeline')).toBe(true);
    expect(timelineCountsFor('profile', 'UserTweets')).toBe(true);
    expect(timelineCountsFor('profile', 'UserTweetsAndReplies')).toBe(true);
    // A column the user wandered off in: a profile opened inside For You.
    expect(timelineCountsFor('for-you', 'UserTweets')).toBe(false);
    expect(timelineCountsFor('mentions', 'TweetDetail')).toBe(false);
  });

  it('counts any timeline seen by the reader', () => {
    expect(timelineCountsFor('post', 'HomeTimeline')).toBe(true);
    expect(timelineCountsFor('post', 'CreateTweet')).toBe(false);
  });
});

describe('post pages', () => {
  it('opens post.url when it is this post on x.com', () => {
    expect(postPageUrl({ id: '1985100000000000101', url: 'https://x.com/rarabuilds/status/1985100000000000101' })).toBe(
      'https://x.com/rarabuilds/status/1985100000000000101',
    );
    expect(postPageUrl({ id: '123', url: 'https://twitter.com/rarabuilds/status/123/photo/1' })).toBe('https://x.com/rarabuilds/status/123');
  });

  it('falls back to /i/status/<id> for any other url', () => {
    expect(postPageUrl({ id: '123', url: 'https://x.com/rarabuilds/status/999' })).toBe('https://x.com/i/status/123');
    expect(postPageUrl({ id: '123', url: 'https://evil.example/rarabuilds/status/123' })).toBe('https://x.com/i/status/123');
    expect(postPageUrl({ id: '123', url: 'javascript:alert(1)' })).toBe('https://x.com/i/status/123');
    expect(postPageUrl({ id: '123' })).toBe('https://x.com/i/status/123');
  });

  it('is null for an id that is not an X id', () => {
    expect(postPageUrl({ id: '../../settings' })).toBeNull();
    expect(postPageUrl({ id: '' })).toBeNull();
  });

  it('builds the reply intent with the text encoded', () => {
    const url = intentUrl('123', 'Line one & two\n#3 is 100% \u{1F600}?');
    expect(url).toBe('https://x.com/intent/post?in_reply_to=123&text=Line%20one%20%26%20two%0A%233%20is%20100%25%20%F0%9F%98%80%3F');
    const parsed = new URL(url);
    expect(parsed.searchParams.get('in_reply_to')).toBe('123');
    expect(parsed.searchParams.get('text')).toBe('Line one & two\n#3 is 100% \u{1F600}?');
  });

  it('reads status ids from hrefs', () => {
    expect(statusIdFromHref('/rarabuilds/status/1985100000000000101')).toBe('1985100000000000101');
    expect(statusIdFromHref('https://x.com/rarabuilds/status/123/analytics')).toBe('123');
    expect(statusIdFromHref('https://twitter.com/i/web/status/456?s=20')).toBe('456');
    expect(statusIdFromHref('/rarabuilds')).toBeUndefined();
  });
});

describe('captureOperation', () => {
  it('names GraphQL operations', () => {
    expect(captureOperation('https://x.com/i/api/graphql/abcDEF_123-xyz/HomeTimeline?variables=%7B%7D')).toBe('HomeTimeline');
    expect(captureOperation('https://x.com/i/api/graphql/Q1w2E3/TweetDetail')).toBe('TweetDetail');
    expect(captureOperation('https://api.x.com/graphql/Q1w2E3/CreateTweet')).toBe('CreateTweet');
    expect(captureOperation('https://twitter.com/i/api/graphql/Q1w2E3/UserByScreenName?x=1')).toBe('UserByScreenName');
  });

  it('maps the older REST mentions endpoint', () => {
    expect(captureOperation('https://x.com/i/api/2/notifications/mentions.json?count=20')).toBe('NotificationsTimeline');
  });

  it('ignores everything else', () => {
    expect(captureOperation('https://x.com/i/api/1.1/jot/client_event.json')).toBeNull();
    expect(captureOperation('https://evil.example/i/api/graphql/abc/HomeTimeline')).toBeNull();
    expect(captureOperation('http://x.com/i/api/graphql/abc/HomeTimeline')).toBeNull();
    expect(captureOperation('https://x.com/i/api/graphql/abc/')).toBeNull();
  });
});

describe('isSignedOutPage', () => {
  it('spots X pages a signed-out visitor lands on', () => {
    expect(isSignedOutPage('https://x.com/')).toBe(true);
    expect(isSignedOutPage(LOGIN_URL)).toBe(true);
    expect(isSignedOutPage('https://x.com/i/flow/login?redirect_after_login=%2Fhome')).toBe(true);
    expect(isSignedOutPage('https://x.com/logout/')).toBe(true);
    expect(isSignedOutPage('https://x.com/home')).toBe(false);
    expect(isSignedOutPage('https://example.com/')).toBe(false);
    expect(isSignedOutPage('nonsense')).toBe(false);
  });
});

describe('plainChromeUserAgent', () => {
  it('removes the app and Electron tokens and reduces the version like Chrome', () => {
    const electron =
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Kotodama/0.9.0 Chrome/142.0.7444.59 Electron/45.2.1 Safari/537.36';
    expect(plainChromeUserAgent(electron)).toBe('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36');
  });

  it('works without an app token, and leaves an unknown shape alone except for Electron', () => {
    expect(plainChromeUserAgent('Mozilla/5.0 (X11) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.1.2.3 Electron/38.0.0 Safari/537.36')).toBe(
      'Mozilla/5.0 (X11) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
    );
    expect(plainChromeUserAgent('Something/1.0 Electron/45.0.0')).toBe('Something/1.0');
  });
});
