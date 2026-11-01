// Scripts XHost runs inside x.com pages, kept in one place so the selectors
// they depend on are easy to find when X changes its markup. Each is a single
// expression whose value is plain JSON.
//
// They run in Kotodama's own isolated world (KD_WORLD), so the page can't
// tamper with them, except READ_INITIAL_STATE and DISABLE_WINDOW_CLOSE, which
// need the page's own globals. What comes back is untrusted: XHost sanitizes
// it like everything else read from X.
//
// None of them posts, likes, follows or scrolls the timeline. The only clicks
// are the one SELECT_FOLLOWING_TAB makes to set up a Following column, and
// FOCUS_REPLY_BOX's click on the reply text box itself. Nothing presses Reply
// or Post, and nothing sends Enter.

/** Isolated world id for these scripts. Electron's preload world is 999. */
export const KD_WORLD = 1036;

/** X's reply composer: the text box of the intent page or of a post's inline reply. */
const REPLY_BOX = `document.querySelector('[data-testid="tweetTextarea_0"]')`;
/** The contenteditable itself (the test id sits on it or on a wrapper). */
const EDITABLE = `(function (box) { return !box ? null : box.matches('[contenteditable="true"]') ? box : box.querySelector('[contenteditable="true"]') || box; })(${REPLY_BOX})`;

/** X's reply composer is on the page. */
export const COMPOSER_READY = `!!${REPLY_BOX}`;

/** The text in X's reply box, or null when there is no box. */
export const COMPOSER_TEXT = `(function () { var el = ${EDITABLE}; return el ? String(el.innerText || el.textContent || '') : null; })()`;

/**
 * Focus the reply box: one click dispatched to the text box element itself
 * (it can't land on anything else, the way a click at screen coordinates
 * could if the page shifted), then focus, caret at the end. True when the box
 * has focus.
 */
export const FOCUS_REPLY_BOX = `(function () {
  var el = ${EDITABLE};
  if (!el) return false;
  var has = function () { var a = document.activeElement; return !!a && (a === el || el.contains(a)); };
  if (!has()) {
    el.scrollIntoView({ block: 'center', inline: 'nearest' });
    el.click();
    el.focus();
  }
  if (!has()) return false;
  var sel = window.getSelection();
  if (sel) { var range = document.createRange(); range.selectNodeContents(el); range.collapse(false); sel.removeAllRanges(); sel.addRange(range); }
  return true;
})()`;

/**
 * A Following column: pick X's "Following" tab on x.com/home once. The home
 * tab list is "For you", "Following", then any pinned lists; the second tab is
 * Following in every language. 'wait' until X has drawn the tabs.
 */
export const SELECT_FOLLOWING_TAB = `(function () {
  var list = document.querySelector('[data-testid="primaryColumn"] [role="tablist"]') || document.querySelector('[role="tablist"]');
  var tabs = list ? list.querySelectorAll('[role="tab"]') : [];
  if (tabs.length < 2) return 'wait';
  if (tabs[1].getAttribute('aria-selected') === 'true') return 'done';
  tabs[1].click();
  return 'clicked';
})()`;

/**
 * Main world: the signed-in account from X's server-rendered state. Returns
 * only strings, never X's objects.
 */
export const READ_INITIAL_STATE = `(function () {
  try {
    var s = window.__INITIAL_STATE__;
    var id = s && s.session && s.session.user_id;
    if (!id) return null;
    var users = s.entities && s.entities.users && s.entities.users.entities;
    var u = users && users[String(id)];
    if (!u || typeof u !== 'object') return { id: String(id) };
    var core = u.core && typeof u.core === 'object' ? u.core : {};
    var pick = function (a, b) { return typeof a === 'string' ? a : typeof b === 'string' ? b : undefined; };
    return {
      id: String(id),
      handle: pick(u.screen_name, core.screen_name),
      name: pick(u.name, core.name),
      avatar: pick(u.avatar && u.avatar.image_url, u.profile_image_url_https),
    };
  } catch (e) {
    return null;
  }
})()`;

/** Last resort: the account from X's navigation (profile link, account switcher, avatar). */
export const READ_ACCOUNT_DOM = `(function () {
  var out = {};
  var link = document.querySelector('a[data-testid="AppTabBar_Profile_Link"]');
  var m = /^\\/([A-Za-z0-9_]{1,20})(?:[/?#]|$)/.exec(link ? link.getAttribute('href') || '' : '');
  if (m) out.handle = m[1];
  var sw = document.querySelector('[data-testid="SideNav_AccountSwitcher_Button"]');
  if (sw) {
    var texts = Array.prototype.map.call(sw.querySelectorAll('span'), function (s) { return (s.textContent || '').trim(); }).filter(Boolean);
    var at = texts.filter(function (t) { return /^@[A-Za-z0-9_]{1,20}$/.test(t); })[0];
    if (at && !out.handle) out.handle = at.slice(1);
    var name = texts.filter(function (t) { return t.charAt(0) !== '@'; })[0];
    if (name) out.name = name;
  }
  var img = document.querySelector('[data-testid="SideNav_AccountSwitcher_Button"] img, [data-testid="DashButton_ProfileIcon_Link"] img');
  if (img) out.avatar = img.getAttribute('src');
  return out;
})()`;

/**
 * Main world, insert view only. X's composer may call window.close() after
 * the user posts; in an embedded view that would destroy the view under the
 * open sheet (and race the CreateTweet capture). The page stays; the user
 * closes the sheet.
 */
export const DISABLE_WINDOW_CLOSE = `(function () { try { window.close = function () {}; } catch (e) {} return true; })()`;
