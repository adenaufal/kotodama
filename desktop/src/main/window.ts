import { join } from 'node:path';
import { BrowserWindow, screen, shell } from 'electron';

/** Mist, the window chrome color, so the window never flashes white while loading. */
const MIST = '#ECEFF3';
const INK = '#16151A';

export function createMainWindow(preload: string, icon: string, options: { hidden?: boolean } = {}): BrowserWindow {
  const { width: areaW, height: areaH } = screen.getPrimaryDisplay().workAreaSize;
  const win = new BrowserWindow({
    // Screenshot runs use the prototype's exact 1536x864 frame.
    width: options.hidden ? 1536 : Math.min(1536, areaW - 32),
    height: options.hidden ? 864 : Math.min(864, areaH - 32),
    minWidth: 1080,
    minHeight: 640,
    show: false,
    title: 'Kotodama',
    icon,
    backgroundColor: MIST,
    // Our own 40px title bar; Windows draws the min/max/close buttons over its right end.
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: MIST, symbolColor: INK, height: 40 },
    webPreferences: {
      preload,
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false,
      // Screenshot runs never show the window; keep it rendering at full speed.
      backgroundThrottling: !options.hidden,
    },
  });

  // Screenshot runs (KOTODAMA_SHOTS) paint without ever showing the window.
  if (!options.hidden) win.once('ready-to-show', () => win.show());

  // The app UI never navigates or opens windows; links go to the default browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    if (url !== win.webContents.getURL()) {
      event.preventDefault();
      if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
    }
  });

  const dev = process.env.ELECTRON_RENDERER_URL;
  if (dev) void win.loadURL(dev);
  else void win.loadFile(join(__dirname, '../renderer/index.html'));
  return win;
}
