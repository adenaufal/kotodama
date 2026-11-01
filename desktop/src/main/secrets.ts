import { safeStorage } from 'electron';
import type { KeyStatus, Provider } from '@shared/types';
import { JsonFile } from './store/json-file';

interface StoredKey {
  /** DPAPI-encrypted key, base64. */
  enc: string;
  last4: string;
  ok?: boolean;
  error?: string;
  checkedAt?: string;
}

type KeyFile = Partial<Record<Provider, StoredKey>>;

const PROVIDERS: Provider[] = ['claude', 'openai', 'gemini'];

/**
 * API keys, encrypted with Windows DPAPI through Electron's safeStorage. Keys
 * are decrypted only in the main process, at the moment a request is made.
 * The renderer only ever sees KeyStatus (configured, last 4, last test result).
 */
export class Secrets {
  private readonly file: JsonFile<KeyFile>;

  constructor(path: string) {
    this.file = new JsonFile<KeyFile>(path, () => ({}), (raw) => (raw && typeof raw === 'object' ? (raw as KeyFile) : {}), 0);
  }

  available(): boolean {
    return safeStorage.isEncryptionAvailable();
  }

  set(provider: Provider, key: string): KeyStatus {
    const clean = key.trim();
    if (!clean) return this.clear(provider);
    if (!this.available()) throw new Error("Windows couldn't protect the key on this PC (DPAPI is unavailable), so it wasn't saved.");
    const enc = safeStorage.encryptString(clean).toString('base64');
    this.file.update((all) => ({ ...all, [provider]: { enc, last4: clean.slice(-4) } }));
    return this.status(provider);
  }

  get(provider: Provider): string | null {
    const stored = this.file.get()[provider];
    if (!stored) return null;
    try {
      return safeStorage.decryptString(Buffer.from(stored.enc, 'base64'));
    } catch {
      return null;
    }
  }

  clear(provider: Provider): KeyStatus {
    this.file.update((all) => {
      const next = { ...all };
      delete next[provider];
      return next;
    });
    return this.status(provider);
  }

  /** Remember the result of the last test or real request. */
  mark(provider: Provider, ok: boolean, error?: string): KeyStatus {
    this.file.update((all) => {
      const stored = all[provider];
      if (!stored) return all;
      return { ...all, [provider]: { ...stored, ok, error: ok ? undefined : error, checkedAt: new Date().toISOString() } };
    });
    return this.status(provider);
  }

  status(provider: Provider): KeyStatus {
    const stored = this.file.get()[provider];
    if (!stored) return { provider, configured: false };
    return { provider, configured: true, last4: stored.last4, ok: stored.ok, error: stored.error, checkedAt: stored.checkedAt };
  }

  all(): Record<Provider, KeyStatus> {
    return Object.fromEntries(PROVIDERS.map((p) => [p, this.status(p)])) as Record<Provider, KeyStatus>;
  }

  flush(): void {
    this.file.flush();
  }
}
