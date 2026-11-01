// Display helpers for Sent entries. xLang is also used by Voices ("Try it").

import { ago, plural } from '@shared/format';
import type { SentEntry, SentStatus } from '@shared/types';

/** How each status reads, and its tone class: leaf for posted, amber for inserted, ink-3 for drafted. */
export const STATUS: Record<SentStatus, { label: string; tone: '' | 'ok' | 'warn' }> = {
  posted: { label: 'Posted', tone: 'ok' },
  inserted: { label: 'Inserted, not posted', tone: 'warn' },
  drafted: { label: 'Drafted only', tone: '' },
};

/** When the entry last moved: posted, else inserted, else opened. */
export function entryTime(e: SentEntry): string {
  return e.postedAt ?? e.insertedAt ?? e.openedAt;
}

/** X's language code as an HTML lang: 'in' is Indonesian. X's und, zxx and q* codes get none. */
export function xLang(code: string | undefined): string | undefined {
  if (!code || !/^[a-z]{2}$/.test(code)) return undefined;
  return code === 'in' ? 'id' : code === 'iw' ? 'he' : code;
}

/** "12 likes, 2 replies"; zero counts are left out, so it can be empty. */
export function likesAndReplies(g: { likes: number; replies: number }): string {
  return [g.likes ? plural(g.likes, 'like') : '', g.replies ? plural(g.replies, 'reply', 'replies') : ''].filter(Boolean).join(', ');
}

const DAY = 864e5;
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function startOfDay(t: number): number {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** The list's group headings: Today, Yesterday, Earlier this week, then months. */
export function dayGroup(iso: string, now: number = Date.now()): string {
  const t = Date.parse(iso);
  const today = startOfDay(now);
  if (t >= today) return 'Today';
  if (t >= startOfDay(today - 1)) return 'Yesterday';
  if (t >= startOfDay(today - 6 * DAY)) return 'Earlier this week';
  const d = new Date(t);
  return d.getFullYear() === new Date(now).getFullYear() ? MONTHS[d.getMonth()] : `${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/** The time on a row: 10:04 today and yesterday, the weekday this week, then the date. */
export function rowTime(iso: string, now: number = Date.now()): string {
  const t = Date.parse(iso);
  const d = new Date(t);
  const today = startOfDay(now);
  if (t >= startOfDay(today - 1)) return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  if (t >= startOfDay(today - 6 * DAY)) return WEEKDAYS[d.getDay()];
  return ago(iso, now);
}
