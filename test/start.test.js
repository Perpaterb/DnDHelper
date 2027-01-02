import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import path from 'node:path';
import { Table } from './helpers.js';

const root = path.join(import.meta.dirname, '..');
const children = (pid) => execFileSync('ps', ['-o', 'pid=', '--ppid', String(pid)], { encoding: 'utf8' }).trim().split(/\s+/).map(Number);

test('US-027: a game that crashes comes back by itself, and stops when asked', { timeout: 20_000 }, async (t) => {
  const table = new Table();
  table.env.PORT = String(20000 + (process.pid % 20000));
  const keeper = spawn(process.execPath, ['scripts/start.js'], { cwd: root, env: table.env, stdio: ['ignore', 'pipe', 'ignore'] });
  t.after(() => keeper.kill());
  let heard = '';
  let starts = 0;
  const started = (n) => new Promise((done) => {
    const look = () => { if (starts >= n) done(); else keeper.stdout.once('data', () => setImmediate(look)); };
    look();
  });
  keeper.stdout.on('data', (d) => { heard += d; starts = heard.split('Story screen').length - 1; });
  const url = `http://localhost:${table.env.PORT}/api/state`;
  await started(1);
  const [first] = children(keeper.pid);
  process.kill(first, 'SIGKILL');
  await started(2);
  assert.equal((await fetch(url)).status, 200);
  assert.notEqual(children(keeper.pid)[0], first);

  const code = new Promise((done) => keeper.once('exit', done));
  keeper.kill('SIGTERM');
  assert.equal(await code, 0);
  await assert.rejects(fetch(url), 'nothing is left running');
});
