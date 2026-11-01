// Small display helpers shared by main (toasts, summaries) and the renderer.

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** X-style relative time: "now", "12m", "2h", "3d", then "Oct 12" (and the year if it differs). */
export function ago(iso: string | undefined, now: number = Date.now()): string {
  if (!iso) return '';
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return '';
  const s = Math.max(0, Math.round((now - t) / 1000));
  if (s < 60) return 'now';
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h`;
  const d = Math.floor(h / 24);
  if (d < 7) return `${d}d`;
  const date = new Date(t);
  const label = `${MONTHS[date.getMonth()]} ${date.getDate()}`;
  return date.getFullYear() === new Date(now).getFullYear() ? label : `${label}, ${date.getFullYear()}`;
}

/** Long form for sentences: "12 minutes", "2 hours", "3 days". */
export function agoLong(iso: string | undefined, now: number = Date.now()): string {
  if (!iso) return '';
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (s < 60) return 'under a minute';
  const m = Math.floor(s / 60);
  if (m < 60) return plural(m, 'minute');
  const h = Math.floor(m / 60);
  if (h < 24) return plural(h, 'hour');
  return plural(Math.floor(h / 24), 'day');
}

/** 999 → "999", 1234 → "1.2K", 12000 → "12K", 1500000 → "1.5M". */
export function compact(n: number | undefined): string {
  if (n === undefined || !Number.isFinite(n)) return '';
  const abs = Math.abs(n);
  const fmt = (v: number, unit: string) => `${v >= 10 ? Math.round(v) : Math.round(v * 10) / 10}${unit}`;
  if (abs >= 1e9) return fmt(n / 1e9, 'B');
  if (abs >= 1e6) return fmt(n / 1e6, 'M');
  if (abs >= 1e4) return fmt(n / 1e3, 'K');
  if (abs >= 1e3) return fmt(n / 1e3, 'K');
  return String(n);
}

export function plural(n: number, word: string, many = `${word}s`): string {
  return `${n} ${n === 1 ? word : many}`;
}

/** "2 min", "45 sec", "1 h 5 min". */
export function duration(ms: number | undefined): string {
  if (ms === undefined || !Number.isFinite(ms)) return '';
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} sec`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h ${m % 60} min`;
}

/** Character count as X counts it for plain text (URLs count 23, emoji 2). Close enough for a hint. */
export function xLength(text: string): number {
  const withoutUrls = text.replace(/https?:\/\/\S+/g, 'x'.repeat(23));
  let n = 0;
  for (const ch of withoutUrls) n += ch.codePointAt(0)! > 0xffff ? 2 : 1;
  return n;
}

export function initial(name: string | undefined): string {
  const ch = (name ?? '').trim().match(/\p{L}|\p{N}/u)?.[0];
  return ch ? ch.toUpperCase() : '?';
}

/** Stable avatar color class c1–c7 from a handle, for letter avatars. */
export function avatarClass(handle: string | undefined): string {
  let h = 0;
  for (const ch of handle ?? '') h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return `c${(h % 7) + 1}`;
}
