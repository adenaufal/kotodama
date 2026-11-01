// Runs electron-vite with ELECTRON_RUN_AS_NODE cleared. Some hosts (editors and
// agent shells built on Electron) export it, and Electron then starts as plain
// Node: `require('electron')` returns a path and the app never opens a window.
const { spawn } = require('node:child_process');

delete process.env.ELECTRON_RUN_AS_NODE;
const bin = require('node:path').join(__dirname, '..', 'node_modules', 'electron-vite', 'bin', 'electron-vite.js');
const child = spawn(process.execPath, [bin, ...process.argv.slice(2)], { stdio: 'inherit', env: process.env });
child.on('exit', (code, signal) => process.exit(signal ? 1 : (code ?? 0)));
