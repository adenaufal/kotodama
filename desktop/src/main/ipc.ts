import { ipcMain, type WebContents } from 'electron';
import { INVOKE_CHANNEL, type KotoMethod, type Rect, type ViewId } from '@shared/ipc';
import type { KotoApp } from './app';

type Handler = (...args: never[]) => unknown;

/** Every renderer call, by dotted method name. Keep in step with KotoApi in shared/ipc.ts. */
function handlers(app: KotoApp): Record<KotoMethod, Handler> {
  return {
    getSnapshot: () => app.getSnapshot(),
    'settings.update': (patch: Parameters<KotoApp['updateSettings']>[0]) => app.updateSettings(patch),
    'keys.set': (provider: Parameters<KotoApp['setKey']>[0], key: string) => app.setKey(provider, key),
    'keys.test': (provider: Parameters<KotoApp['testKey']>[0], model?: string) => app.testKey(provider, model),
    'keys.clear': (provider: Parameters<KotoApp['clearKey']>[0]) => app.clearKey(provider),
    'x.startLogin': () => app.startLogin(),
    'x.signOut': () => app.signOut(),
    'x.refreshSession': () => app.refreshSession(),
    'views.place': (id: ViewId, rect: Rect | null) => app.placeView(id, rect),
    'views.snapshot': (id: ViewId) => app.snapshotView(id),
    'columns.add': (column: Parameters<KotoApp['addColumn']>[0]) => app.addColumn(column),
    'columns.remove': (id: string) => app.removeColumn(id),
    'columns.move': (id: string, dir: -1 | 1) => app.moveColumn(id, dir),
    'columns.refresh': (id: string) => app.refreshColumn(id),
    'columns.setPaused': (id: string, paused: boolean) => app.setColumnPaused(id, paused),
    'desk.open': (postId: string) => app.openPost(postId),
    'desk.skip': (postId: string) => app.skip(postId),
    'desk.retryReading': (postId: string) => app.retryReading(postId),
    'desk.draft': (request: Parameters<KotoApp['draft']>[0]) => app.draft(request),
    'desk.stop': (postId: string) => app.stopDraft(postId),
    'desk.rewrite': (postId: string, index: number) => app.rewriteDraft(postId, index),
    'desk.pick': (postId: string, index: number) => app.pickDraft(postId, index),
    'desk.edit': (postId: string, index: number, text: string) => app.editDraft(postId, index, text),
    'desk.insert': (postId: string, text: string) => app.insert(postId, text),
    'desk.closeInsert': () => app.closeInsert(),
    'desk.openOnX': (postId: string) => app.openOnX(postId),
    'slop.check': (text: string, voiceId?: string) => app.checkSlop(text, voiceId),
    'voices.save': (voice: Parameters<KotoApp['saveVoice']>[0]) => app.saveVoice(voice),
    'voices.remove': (id: string) => app.removeVoice(id),
    'voices.setDefault': (id: string) => app.setDefaultVoice(id),
    'voices.trySample': (voice: Parameters<KotoApp['trySample']>[0], sample: string) => app.trySample(voice, sample),
    'voices.learn': () => app.learn(),
    'voices.stopLearning': () => app.stopLearning(),
    'sent.list': (query: Parameters<KotoApp['listSent']>[0]) => app.listSent(query),
    'sent.summary': () => app.sentSummary(),
    'sent.remove': (id: string) => app.removeSent(id),
    'sent.clear': () => app.clearSent(),
    'app.openExternal': (url: string) => app.openExternal(url),
    'app.exportData': () => app.exportData(),
    'app.setStartWithWindows': (on: boolean) => app.setStartWithWindows(on),
  };
}

/** `ui` is the app window's renderer: the only caller allowed. x.com views use their own channels. */
export function registerIpc(app: KotoApp, ui: WebContents): () => void {
  const table = handlers(app) as Record<string, (...args: unknown[]) => unknown>;
  ipcMain.handle(INVOKE_CHANNEL, async (event, method: string, ...args: unknown[]) => {
    if (event.sender !== ui) throw new Error('Not allowed');
    const fn = table[method];
    if (!fn) throw new Error(`Unknown method: ${method}`);
    return fn(...args);
  });
  // Placing views happens on every resize frame; fire-and-forget keeps it cheap.
  ipcMain.on('koto:place', (event, id: ViewId, rect: Rect | null) => {
    if (event.sender === ui) app.placeView(id, rect);
  });
  return () => {
    ipcMain.removeHandler(INVOKE_CHANNEL);
    ipcMain.removeAllListeners('koto:place');
  };
}

