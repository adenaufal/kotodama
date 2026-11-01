import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'electron-vite';

const shared = { '@shared': resolve('src/shared') };
// scripts/shots.cjs builds into its own folder so parallel screenshot runs never
// overwrite each other's bundle (or a running dev build).
const out = process.env.KOTODAMA_OUT ?? 'out';

export default defineConfig({
  main: {
    resolve: { alias: shared },
    build: {
      outDir: `${out}/main`,
      rollupOptions: { input: { index: resolve('src/main/index.ts') } },
    },
  },
  preload: {
    resolve: { alias: shared },
    build: {
      outDir: `${out}/preload`,
      // Both preloads run sandboxed, so each must be one self-contained CommonJS file.
      isolatedEntries: true,
      externalizeDeps: false,
      rollupOptions: {
        input: { index: resolve('src/preload/index.ts'), x: resolve('src/preload/x.ts') },
      },
    },
  },
  renderer: {
    root: resolve('src/renderer'),
    resolve: { alias: { ...shared, '@': resolve('src/renderer/src') } },
    plugins: [react()],
    // An inline config stops Vite from walking up to the extension's Tailwind
    // postcss.config.js in the repo root. The app's CSS is plain CSS.
    css: { postcss: {} },
    build: {
      outDir: `${out}/renderer`,
      rollupOptions: { input: { index: resolve('src/renderer/index.html') } },
    },
  },
});
