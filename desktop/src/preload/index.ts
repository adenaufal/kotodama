// Preload for the app window: exposes `window.koto` (the KotoApi in
// shared/ipc.ts) and nothing else. Runs sandboxed with context isolation.

import { contextBridge, ipcRenderer } from 'electron';
import { EVENT_CHANNEL, INVOKE_CHANNEL, type KotoApi, type KotoEvent, type KotoMethod, type Rect, type ViewId } from '../shared/ipc';

const call =
  (method: KotoMethod) =>
  (...args: unknown[]) =>
    ipcRenderer.invoke(INVOKE_CHANNEL, method, ...args);

const api = {
  getSnapshot: call('getSnapshot'),
  on(listener: (event: KotoEvent) => void) {
    const handler = (_: unknown, event: KotoEvent) => listener(event);
    ipcRenderer.on(EVENT_CHANNEL, handler);
    return () => {
      ipcRenderer.removeListener(EVENT_CHANNEL, handler);
    };
  },
  settings: { update: call('settings.update') },
  keys: { set: call('keys.set'), test: call('keys.test'), clear: call('keys.clear') },
  x: { startLogin: call('x.startLogin'), signOut: call('x.signOut'), refreshSession: call('x.refreshSession') },
  views: {
    place(id: ViewId, rect: Rect | null) {
      ipcRenderer.send('koto:place', id, rect);
    },
    snapshot: call('views.snapshot'),
  },
  columns: {
    add: call('columns.add'),
    remove: call('columns.remove'),
    move: call('columns.move'),
    refresh: call('columns.refresh'),
    setPaused: call('columns.setPaused'),
  },
  desk: {
    open: call('desk.open'),
    skip: call('desk.skip'),
    retryReading: call('desk.retryReading'),
    draft: call('desk.draft'),
    stop: call('desk.stop'),
    rewrite: call('desk.rewrite'),
    pick: call('desk.pick'),
    edit: call('desk.edit'),
    insert: call('desk.insert'),
    closeInsert: call('desk.closeInsert'),
    openOnX: call('desk.openOnX'),
  },
  slop: { check: call('slop.check') },
  voices: {
    save: call('voices.save'),
    remove: call('voices.remove'),
    setDefault: call('voices.setDefault'),
    trySample: call('voices.trySample'),
    learn: call('voices.learn'),
    stopLearning: call('voices.stopLearning'),
  },
  sent: { list: call('sent.list'), summary: call('sent.summary'), remove: call('sent.remove'), clear: call('sent.clear') },
  app: {
    openExternal: call('app.openExternal'),
    exportData: call('app.exportData'),
    setStartWithWindows: call('app.setStartWithWindows'),
  },
} as unknown as KotoApi;

contextBridge.exposeInMainWorld('koto', api);
