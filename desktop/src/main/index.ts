import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { app, BrowserWindow, Menu } from 'electron';
import { KotoApp } from './app';
import { registerIpc } from './ipc';
import { logWarn, startDiagnostics } from './log';
import { runShots, shotList } from './shots';
import { createMainWindow } from './window';

// KOTODAMA_DEMO=1 (or --demo): sample data and an offline AI, in a separate
// profile folder. KOTODAMA_DEMO=fresh starts the demo at onboarding.
const demoFlag = process.env.KOTODAMA_DEMO ?? (process.argv.includes('--demo') ? '1' : '');
const demo: false | 'seeded' | 'fresh' = demoFlag === 'fresh' ? 'fresh' : demoFlag ? 'seeded' : false;
// Screenshot runs get a throwaway profile and skip the single-instance lock, so
// several can run at once next to a normal Kotodama, always from the same seed.
const shots = shotList();
if (shots) {
  app.setPath('userData', process.env.KOTODAMA_PROFILE ?? mkdtempSync(join(tmpdir(), 'kotodama-shots-')));
  // Keep painting even if Windows reports the (transparent) shot window as covered.
  app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
} else if (demo) app.setPath('userData', join(app.getPath('appData'), 'Kotodama Demo'));

app.setName('Kotodama');
if (process.platform === 'win32') app.setAppUserModelId('app.kotodama.desktop');

startDiagnostics(app.getPath('userData'));
app.on('render-process-gone', (_event, _contents, details) => logWarn('app', `A page process ended: ${details.reason} (exit ${details.exitCode})`));
app.on('child-process-gone', (_event, details) => logWarn('app', `${details.type} process ended: ${details.reason} (exit ${details.exitCode})`));

let koto: KotoApp | null = null;

function resource(name: string): string {
  // KOTODAMA_RESOURCES is set by scripts/shots.cjs, whose build lives outside the app folder.
  const fromEnv = process.env.KOTODAMA_RESOURCES;
  if (fromEnv) return join(fromEnv, name);
  const packaged = join(process.resourcesPath, 'resources', name);
  return existsSync(packaged) ? packaged : join(app.getAppPath(), 'resources', name);
}

if (!shots && !app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const win = BrowserWindow.getAllWindows()[0];
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });

  // No app menu: Kotodama draws its own title bar, and the default menu's
  // accelerators (Ctrl+Shift+I opens DevTools, Ctrl+R reloads) would swallow
  // shortcuts the UI uses. Editing keys still work natively on Windows.
  Menu.setApplicationMenu(null);

  app.whenReady().then(async () => {
    const win = createMainWindow(join(__dirname, '../preload/index.js'), resource('icon.png'), { hidden: !!shots });
    koto = new KotoApp({
      window: win,
      userData: app.getPath('userData'),
      demo,
      preloadX: join(__dirname, '../preload/x.js'),
      version: app.getVersion(),
    });
    registerIpc(koto, win.webContents);
    if (!app.isPackaged) {
      win.webContents.on('before-input-event', (_event, input) => {
        if (input.type === 'keyDown' && input.key === 'F12') win.webContents.toggleDevTools();
      });
    }
    await koto.start();
    if (shots) await runShots(win, shots);
  });

  app.on('before-quit', () => {
    koto?.dispose();
    koto = null;
  });

  app.on('window-all-closed', () => app.quit());
}
