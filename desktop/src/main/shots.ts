// Screenshot mode for QA: KOTODAMA_SHOTS=<json file or inline JSON> runs the
// app hidden, opens each deep link, saves a PNG of the app UI and quits.
//   [["desk-default", "view=desk"], ["settings-ai", "view=settings&section=ai"]]
// PNGs go to KOTODAMA_SHOT_DIR (default: ./shots). Native x.com views that are
// showing are captured too and drawn into their slots, so a shot looks like the
// window does.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { app, WebContentsView, type BrowserWindow } from 'electron';

export type Shot = [name: string, hash: string, waitMs?: number];

export function shotList(): Shot[] | null {
  const raw = process.env.KOTODAMA_SHOTS;
  if (!raw) return null;
  try {
    const text = existsSync(raw) ? readFileSync(raw, 'utf8') : raw;
    const list = JSON.parse(text) as Shot[];
    return Array.isArray(list) && list.length ? list : null;
  } catch (error) {
    console.error('[shots] KOTODAMA_SHOTS is not valid JSON:', error);
    return null;
  }
}

export async function runShots(win: BrowserWindow, shots: Shot[]): Promise<void> {
  const dir = resolve(process.env.KOTODAMA_SHOT_DIR ?? 'shots');
  mkdirSync(dir, { recursive: true });
  // Chromium doesn't paint a hidden or covered window, and native views created
  // later (X's reply box) never get a frame. So the window is shown on top, but
  // fully transparent, click-through, unfocused and off the taskbar: nothing
  // appears on the user's screen. index.ts also turns off occlusion tracking.
  win.setOpacity(0);
  win.setIgnoreMouseEvents(true);
  win.setSkipTaskbar(true);
  win.setAlwaysOnTop(true, 'screen-saver');
  win.showInactive();
  const wc = win.webContents;
  if (wc.isLoading()) await new Promise<void>((done) => wc.once('did-finish-load', () => done()));
  await wc.executeJavaScript('document.fonts.ready.then(() => true)');
  // A hidden window may not advance CSS animations, which left dialogs frozen on
  // their first frame. Shots show every animation and transition at its end.
  await wc.insertCSS(
    '*,*::before,*::after{animation-delay:0s!important;animation-duration:1ms!important;transition-delay:0s!important;transition-duration:1ms!important}',
    { cssOrigin: 'user' },
  );
  await sleep(1200);
  for (const [name, hash, waitMs] of shots) {
    await wc.executeJavaScript(`location.hash = ${JSON.stringify(`#${hash}`)}; true`);
    await sleep(waitMs ?? 900);
    // The first capture of a hidden window can be one state behind; take a
    // throwaway one, let a frame pass, then the real one.
    await nextFrame(win);
    await wc.capturePage();
    await nextFrame(win);
    const image = await wc.capturePage();
    writeFileSync(join(dir, `${name}.png`), await withNativeViews(win, image.toDataURL()));
    console.log(`[shots] ${name}.png`);
  }
  app.quit();
}

/** Draws each visible native view's own capture over the app capture, as a PNG. */
async function withNativeViews(win: BrowserWindow, base: string): Promise<Buffer> {
  const layers: { url: string; x: number; y: number; width: number; height: number }[] = [];
  for (const child of win.contentView.children) {
    if (!(child instanceof WebContentsView) || !child.getVisible() || child.webContents.isDestroyed()) continue;
    const bounds = child.getBounds();
    if (bounds.width < 1 || bounds.height < 1) continue;
    const image = await captureView(child);
    if (image) layers.push({ url: image.toDataURL(), ...bounds });
    else console.warn(`[shots] couldn't capture the view at ${child.webContents.getURL().slice(0, 60)}`);
  }
  if (!layers.length) return Buffer.from(base.slice(base.indexOf(',') + 1), 'base64');
  const contentWidth = win.getContentBounds().width;
  const composed: string = await win.webContents.executeJavaScript(`(async (base, layers, contentWidth) => {
    const load = (src) => new Promise((done, fail) => { const img = new Image(); img.onload = () => done(img); img.onerror = fail; img.src = src; });
    const bg = await load(base);
    const scale = bg.width / contentWidth;
    const canvas = document.createElement('canvas');
    canvas.width = bg.width;
    canvas.height = bg.height;
    const g = canvas.getContext('2d');
    g.drawImage(bg, 0, 0);
    for (const l of layers) g.drawImage(await load(l.url), l.x * scale, l.y * scale, l.width * scale, l.height * scale);
    return canvas.toDataURL('image/png');
  })(${JSON.stringify(base)}, ${JSON.stringify(layers)}, ${contentWidth})`);
  return Buffer.from(composed.slice(composed.indexOf(',') + 1), 'base64');
}

/**
 * A view created while the window is hidden may not have painted yet ("display
 * surface not available"); ask it to repaint and try again.
 */
async function captureView(view: WebContentsView): Promise<Electron.NativeImage | null> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const image = await view.webContents.capturePage().catch(() => null);
    if (image && !image.isEmpty()) return image;
    view.webContents.invalidate();
    await sleep(250);
  }
  return null;
}

/** Two animation frames, or 300 ms if the hidden page isn't producing frames. */
function nextFrame(win: BrowserWindow): Promise<unknown> {
  return win.webContents.executeJavaScript(
    'new Promise((done) => { const t = setTimeout(done, 300); requestAnimationFrame(() => requestAnimationFrame(() => { clearTimeout(t); done(true); })); })',
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((done) => setTimeout(done, ms));
}
