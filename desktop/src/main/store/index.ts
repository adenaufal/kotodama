import { join } from 'node:path';
import { defaultSettings } from '@shared/defaults';
import type { DraftSet, Post, QueueItem, Reading, SentEntry, Settings, Voice } from '@shared/types';
import { JsonFile } from './json-file';

/** Most posts kept on disk between runs (the queue's posts are always kept). */
const MAX_POSTS = 600;
const MAX_SENT = 2000;
const MAX_DESK = 60;

export interface PostsDoc {
  posts: Post[];
  queue: QueueItem[];
}

/** Readings and drafts, so an open post survives a restart. */
export interface DeskDoc {
  readings: Reading[];
  drafts: DraftSet[];
}

export class Stores {
  readonly settings: JsonFile<Settings>;
  readonly voices: JsonFile<Voice[]>;
  readonly sent: JsonFile<SentEntry[]>;
  readonly posts: JsonFile<PostsDoc>;
  readonly desk: JsonFile<DeskDoc>;

  constructor(dir: string) {
    this.settings = new JsonFile(join(dir, 'settings.json'), defaultSettings, migrateSettings);
    this.voices = new JsonFile<Voice[]>(join(dir, 'voices.json'), () => [], (raw) => (Array.isArray(raw) ? (raw as Voice[]) : []));
    this.sent = new JsonFile<SentEntry[]>(join(dir, 'sent.json'), () => [], (raw) => (Array.isArray(raw) ? (raw as SentEntry[]) : []));
    this.posts = new JsonFile<PostsDoc>(join(dir, 'posts.json'), () => ({ posts: [], queue: [] }), (raw) => {
      const doc = raw as Partial<PostsDoc>;
      return { posts: Array.isArray(doc?.posts) ? doc.posts : [], queue: Array.isArray(doc?.queue) ? doc.queue : [] };
    }, 1500);
    this.desk = new JsonFile<DeskDoc>(join(dir, 'desk.json'), () => ({ readings: [], drafts: [] }), (raw) => {
      const doc = raw as Partial<DeskDoc>;
      return { readings: Array.isArray(doc?.readings) ? doc.readings : [], drafts: Array.isArray(doc?.drafts) ? doc.drafts : [] };
    }, 1000);
  }

  savePosts(posts: Map<string, Post>, queue: QueueItem[]): void {
    const keep = new Set(queue.map((q) => q.postId));
    const list = [...posts.values()].sort((a, b) => Date.parse(b.capturedAt) - Date.parse(a.capturedAt));
    const kept = list.filter((p, i) => keep.has(p.id) || i < MAX_POSTS);
    this.posts.set({ posts: kept, queue });
  }

  saveDesk(readings: Map<string, Reading>, drafts: Map<string, DraftSet>): void {
    const newest = <T extends { at: string }>(m: Map<string, T>) =>
      [...m.values()].sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, MAX_DESK);
    this.desk.set({ readings: newest(readings).filter((r) => r.status !== 'reading'), drafts: newest(drafts).filter((d) => d.status !== 'drafting') });
  }

  addSent(update: (all: SentEntry[]) => SentEntry[]): SentEntry[] {
    return this.sent.update((all) => update(all).slice(0, MAX_SENT));
  }

  flush(): void {
    this.settings.flush();
    this.voices.flush();
    this.sent.flush();
    this.posts.flush();
    this.desk.flush();
  }
}

/** Fill in fields added since the file was written, keeping everything the user set. */
export function migrateSettings(raw: unknown): Settings {
  const base = defaultSettings();
  if (!raw || typeof raw !== 'object') return base;
  return deepMerge(base, raw as Partial<Settings>) as Settings;
}

export function deepMerge<T>(base: T, patch: unknown): T {
  if (patch === undefined) return base;
  if (!isPlainObject(base) || !isPlainObject(patch)) return patch as T;
  const out: Record<string, unknown> = { ...(base as Record<string, unknown>) };
  for (const [key, value] of Object.entries(patch)) {
    out[key] = key in out ? deepMerge(out[key], value) : value;
  }
  return out as T;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}
