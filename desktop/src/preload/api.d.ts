import type { KotoApi } from '../shared/ipc';

declare global {
  interface Window {
    /** The main-process API, exposed by src/preload/index.ts. */
    koto: KotoApi;
  }
}

export {};
