// Isolated screenshot run: `npm run shots -- <run-name>`.
// Reads KOTODAMA_SHOTS (required), KOTODAMA_SHOT_DIR and KOTODAMA_DEMO from the
// environment (see src/main/shots.ts). Builds into .shots/<run-name>/ and starts
// that build with a throwaway profile, so several runs can go at once without
// overwriting each other's bundle or tripping the single-instance lock.
const { spawn, spawnSync } = require('node:child_process');
const { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');

const root = join(__dirname, '..');
const name = (process.argv[2] || 'default').replace(/[^\w-]/g, '_');
if (!process.env.KOTODAMA_SHOTS) {
  console.error('[shots] Set KOTODAMA_SHOTS first, e.g. [["desk","view=desk"]].');
  process.exit(2);
}

// Electron hosts (editors, agent shells) may export this; Electron then runs as plain Node.
delete process.env.ELECTRON_RUN_AS_NODE;
const outDir = join(root, '.shots', name);
const env = { ...process.env, KOTODAMA_OUT: outDir, KOTODAMA_RESOURCES: join(root, 'resources') };

const vite = join(root, 'node_modules', 'electron-vite', 'bin', 'electron-vite.js');
const built = spawnSync(process.execPath, [vite, 'build', '--logLevel', 'warn'], { cwd: root, env, stdio: 'inherit' });
if (built.status !== 0) process.exit(built.status ?? 1);

// Launching the folder (not the file) keeps app.getVersion() and the app name right.
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
mkdirSync(outDir, { recursive: true });
writeFileSync(
  join(outDir, 'package.json'),
  JSON.stringify({ name: pkg.name, productName: pkg.productName, version: pkg.version, main: 'main/index.js' }),
);

// A fresh profile per run, removed afterwards: same demo seed every time.
const profile = mkdtempSync(join(tmpdir(), 'kotodama-shots-'));
const electron = require('electron'); // the executable path when required from Node
const app = spawn(electron, [outDir], { cwd: root, env: { ...env, KOTODAMA_PROFILE: profile }, stdio: 'inherit' });
app.on('exit', (code, signal) => {
  rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  process.exit(signal ? 1 : (code ?? 0));
});
