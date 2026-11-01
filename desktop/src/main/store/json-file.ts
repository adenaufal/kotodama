import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

/**
 * One JSON document on disk, held in memory. Reads once at startup, writes are
 * debounced and atomic (write a temp file, then rename over the old one), so a
 * crash mid-write leaves the previous version intact.
 */
export class JsonFile<T> {
  private value: T;
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly path: string,
    fallback: () => T,
    migrate: (raw: unknown) => T = (raw) => raw as T,
    private readonly delayMs = 400,
  ) {
    this.value = this.load(fallback, migrate);
  }

  get(): T {
    return this.value;
  }

  set(next: T): T {
    this.value = next;
    this.schedule();
    return next;
  }

  update(fn: (current: T) => T): T {
    return this.set(fn(this.value));
  }

  /** Write now (on quit, or before a destructive step). */
  flush(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.write();
  }

  private load(fallback: () => T, migrate: (raw: unknown) => T): T {
    try {
      if (existsSync(this.path)) return migrate(JSON.parse(readFileSync(this.path, 'utf8')));
    } catch (error) {
      // A corrupt file must not stop the app; keep a copy for diagnosis and start fresh.
      try {
        renameSync(this.path, `${this.path}.corrupt-${Date.now()}`);
      } catch {
        /* nothing to keep */
      }
      console.error(`[store] could not read ${this.path}:`, error);
    }
    return fallback();
  }

  private schedule(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      this.write();
    }, this.delayMs);
  }

  private write(): void {
    try {
      mkdirSync(dirname(this.path), { recursive: true });
      const tmp = `${this.path}.tmp`;
      writeFileSync(tmp, JSON.stringify(this.value), 'utf8');
      renameSync(tmp, this.path);
    } catch (error) {
      console.error(`[store] could not write ${this.path}:`, error);
    }
  }
}
