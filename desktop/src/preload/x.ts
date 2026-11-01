/// <reference lib="dom" />
/// <reference lib="dom.iterable" />
// Preload for the x.com views (Deck columns, the hidden reader, the sign-in and
// reply-box views). Sandboxed, with context isolation: it sees the DOM and
// ipcRenderer, and X's page can't reach it.
//
// In columns it marks the posts Kotodama picked (the queue's posts; main sends
// their ids on 'x:picked') and adds "Reply with Kotodama" under their action
// row. The button, or R while the pointer is over a picked post, opens the post
// in Kotodama's Desk ('x:open-post').
//
// It never clicks, scrolls, types or posts anything in X's page. The one key it
// takes from X is R over a picked post, where X's own R would open X's reply box.

import { ipcRenderer } from 'electron';
import { X_CHANNELS, type DemoPostedMessage } from '../main/x/channels';

const ARTICLE = 'article[data-testid="tweet"]';
const PICKED_CLASS = 'kd-picked';
/** Set beside the class: X may reset an article's class list when it re-renders. */
const PICKED_ATTR = 'data-kd-picked';
const BUTTON_ATTR = 'data-kd-reply';
const STATUS_PATH = /\/status(?:es)?\/(\d{1,25})(?:[/?#]|$)/;
const SVG_NS = 'http://www.w3.org/2000/svg';
/** Lucide "sparkles": the spark Kotodama marks its own actions with. */
const SPARK = [
  'M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z',
  'M20 3v4M22 5h-4M4 17v2M5 18H3',
];

let picked = new Set<string>();
/** The post under the pointer, for R. */
let hovered: Element | null = null;
let lastSent = { id: '', at: 0 };
let queued = false;

ipcRenderer.on(X_CHANNELS.picked, (_event, ids: unknown) => {
  picked = new Set(Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string' && /^\d{1,25}$/.test(id)) : []);
  schedule();
});

/** A post's status id: from its permalink, the a[href*="/status/"] that holds its <time>. */
function statusIdOf(article: Element): string | null {
  for (const link of article.querySelectorAll('a[href*="/status/"]')) {
    if (!link.querySelector('time')) continue;
    const m = STATUS_PATH.exec(link.getAttribute('href') ?? '');
    if (m) return m[1];
  }
  return null;
}

/** X's action row (reply, repost, like, views...): the last [role="group"] in the post. */
function actionRow(article: Element): Element | null {
  const groups = article.querySelectorAll('[role="group"]');
  return groups.length ? groups[groups.length - 1] : null;
}

function mark(article: Element): void {
  const id = statusIdOf(article);
  const on = id !== null && picked.has(id);
  const existing = article.querySelector(`[${BUTTON_ATTR}]`);
  if (!on) {
    if (article.classList.contains(PICKED_CLASS)) article.classList.remove(PICKED_CLASS);
    if (article.hasAttribute(PICKED_ATTR)) article.removeAttribute(PICKED_ATTR);
    existing?.remove();
    return;
  }
  // Only touch what differs, so marking never feeds the observer a change to react to.
  if (!article.classList.contains(PICKED_CLASS)) article.classList.add(PICKED_CLASS);
  if (article.getAttribute(PICKED_ATTR) !== id) article.setAttribute(PICKED_ATTR, id);
  if (existing?.getAttribute(BUTTON_ATTR) === id) return;
  existing?.remove();
  actionRow(article)?.insertAdjacentElement('afterend', replyButton(id));
}

function replyButton(id: string): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'kd-reply';
  wrap.setAttribute(BUTTON_ATTR, id);
  const button = document.createElement('button');
  button.type = 'button';
  button.title = 'Open this post in Kotodama';
  button.setAttribute('aria-keyshortcuts', 'R');
  const key = document.createElement('kbd');
  key.textContent = 'R';
  key.setAttribute('aria-hidden', 'true');
  button.append(sparkIcon(), document.createTextNode('Reply with Kotodama'), key);
  button.addEventListener('click', (event) => {
    event.preventDefault();
    openPost(id);
  });
  // Presses on the button stay ours: a click that reached X's post would open the post on X.
  for (const type of ['click', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'keydown'] as const) {
    wrap.addEventListener(type, (event) => event.stopPropagation());
  }
  wrap.append(button);
  return wrap;
}

function sparkIcon(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  for (const d of SPARK) {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}

function apply(): void {
  for (const article of document.querySelectorAll(ARTICLE)) mark(article);
}

/** X re-renders constantly; marking runs at most every 80 ms. */
function schedule(): void {
  if (queued) return;
  queued = true;
  setTimeout(() => {
    queued = false;
    apply();
  }, 80);
}

function openPost(id: string): void {
  const now = Date.now();
  if (lastSent.id === id && now - lastSent.at < 600) return;
  lastSent = { id, at: now };
  ipcRenderer.send(X_CHANNELS.openPost, id);
}

function isTyping(el: EventTarget | null): boolean {
  if (!(el instanceof Element)) return false;
  if (el instanceof HTMLElement && el.isContentEditable) return true;
  return !!el.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"], [role="textbox"], [role="combobox"]');
}

/** The post R applies to: the one under the pointer, else the one holding keyboard focus. */
function keyTarget(): Element | null {
  if (hovered?.isConnected) return hovered;
  return document.activeElement?.closest(ARTICLE) ?? null;
}

function start(): void {
  new MutationObserver(schedule).observe(document.documentElement, { childList: true, subtree: true });
  // A safety net for re-renders that only reset an article's attributes.
  setInterval(() => {
    if (picked.size) apply();
  }, 1500);
  schedule();
}

document.addEventListener(
  'pointerover',
  (event) => {
    hovered = event.target instanceof Element ? event.target.closest(ARTICLE) : null;
  },
  true,
);
document.addEventListener(
  'pointerout',
  (event) => {
    if (!event.relatedTarget) hovered = null;
  },
  true,
);
window.addEventListener('blur', () => {
  hovered = null;
});

// Capture phase on window: runs before any of X's own key handlers.
window.addEventListener(
  'keydown',
  (event) => {
    if (event.key !== 'r' && event.key !== 'R') return;
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || event.isComposing) return;
    if (isTyping(event.target) || isTyping(document.activeElement)) return;
    const article = keyTarget();
    const id = article ? statusIdOf(article) : null;
    if (!id || !picked.has(id)) return;
    // A picked post: R opens it in Kotodama, and X's own R (reply) doesn't run.
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!event.repeat) openPost(id);
  },
  true,
);

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
else start();

// Demo pages (resources/demo, file:// only). The user's own click on the demo
// composer's Reply or the demo sign-in's Next stands in for X answering. Main
// ignores these messages outside demo mode.
if (location.protocol === 'file:') {
  document.addEventListener(
    'click',
    (event) => {
      if (!event.isTrusted || !(event.target instanceof Element)) return;
      if (/\/demo\/compose\.html$/i.test(location.pathname)) {
        const reply = event.target.closest('[data-testid="tweetButton"]');
        if (!reply || reply.matches(':disabled, [aria-disabled="true"]')) return;
        const box = document.querySelector('[data-testid="tweetTextarea_0"]');
        const message: DemoPostedMessage = { text: box instanceof HTMLElement ? box.innerText : '' };
        ipcRenderer.send(X_CHANNELS.demoPosted, message);
      } else if (/\/demo\/login\.html$/i.test(location.pathname)) {
        const next = event.target.closest('[data-kd-demo="sign-in"]');
        if (next && !next.matches(':disabled, [aria-disabled="true"]')) ipcRenderer.send(X_CHANNELS.demoSignedIn);
      }
    },
    true,
  );
}
