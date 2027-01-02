// Runs the game and brings it back if it ever stops by itself. Ctrl+C stops it for good.
import { spawn } from 'node:child_process';
import path from 'node:path';

const server = path.join(import.meta.dirname, '..', 'server.js');
const SOON = 5000; // stopping sooner than this means it never really started
let child;
let stopping = false;
let quick = 0;

function run() {
  const began = Date.now();
  child = spawn(process.execPath, [server], { stdio: 'inherit' });
  child.on('exit', (code, signal) => {
    if (stopping) process.exit(0);
    quick = Date.now() - began < SOON ? quick + 1 : 0;
    if (quick >= 5) {
      console.error('The game will not stay running. The reason is above. Is it already open in another terminal?');
      process.exit(1);
    }
    console.error(`The game stopped by itself (${signal ?? code}) at ${new Date().toLocaleTimeString('en-AU')}. Starting it again.`);
    setTimeout(() => { if (!stopping) run(); }, 500);
  });
}

for (const name of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(name, () => {
    stopping = true;
    if (child.exitCode !== null || child.signalCode !== null) process.exit(0);
    child.kill('SIGTERM');
  });
}
run();
