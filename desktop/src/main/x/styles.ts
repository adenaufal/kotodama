// CSS XHost inserts into column views (insertCSS on every page load).
// Kept minimal: X's markup changes often, so these rules only add Kotodama's
// own marks and hide a few pieces of X's chrome a narrow column has no room for.

/**
 * Picked posts: a 2px sakura mark on the left, always. "Reply with Kotodama"
 * (added by preload/x.ts under the action row) shows on hover or keyboard focus.
 * The class and the data attribute are both set, so the mark survives X
 * resetting an article's class list on re-render.
 */
export const PICK_CSS = `
article[data-testid="tweet"].kd-picked,
article[data-testid="tweet"][data-kd-picked] {
  box-shadow: inset 2px 0 0 #D42F78 !important;
}
.kd-reply {
  display: none;
  justify-content: flex-end;
  margin: 6px 0 2px;
}
article.kd-picked:hover .kd-reply,
article.kd-picked:focus-within .kd-reply,
article[data-kd-picked]:hover .kd-reply,
article[data-kd-picked]:focus-within .kd-reply {
  display: flex;
}
.kd-reply > button {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 28px;
  margin: 0;
  padding: 0 5px 0 9px;
  border: 1px solid rgb(22 21 26 / .15);
  border-radius: 8px;
  background: #FFFFFF;
  color: #16151A;
  font-family: inherit;
  font-size: 13px;
  font-weight: 600;
  line-height: 16px;
  white-space: nowrap;
  cursor: pointer;
}
.kd-reply > button:hover { background: #F4F5F8; }
.kd-reply > button:focus-visible { outline: 2px solid #D42F78; outline-offset: 2px; }
.kd-reply svg { width: 14px; height: 14px; flex: none; color: #D42F78; }
.kd-reply kbd {
  display: inline-grid;
  place-items: center;
  min-width: 18px;
  height: 18px;
  padding: 0 4px;
  border-radius: 5px;
  background: #F4F5F8;
  box-shadow: inset 0 -1px 0 rgb(22 21 26 / .15);
  font-family: inherit;
  font-size: 11px;
  font-weight: 600;
  color: #57555F;
}
`;

/**
 * Narrow columns only: X's bottom tab bar, the floating compose button and
 * Premium upsell cards. A cell is hidden only when it holds no post.
 */
export const COLUMN_CSS = `
@media (max-width: 700px) {
  [data-testid="BottomBar"],
  [data-testid^="FloatingActionButton"],
  a[href="/compose/post"][data-testid*="Floating"],
  aside:has(a[href^="/i/premium"]),
  [data-testid="cellInnerDiv"]:has(a[href^="/i/premium"]):not(:has(article)) {
    display: none !important;
  }
}
`;
