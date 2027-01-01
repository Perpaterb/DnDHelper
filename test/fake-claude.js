#!/usr/bin/env node
// Stands in for Claude Code in tests. It speaks the same lines over standard input and output,
// says what the test's script tells it to, and uses the game's real tools.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import readline from 'node:readline';

const args = process.argv.slice(2);
const after = (flag) => args[args.indexOf(flag) + 1];
const { DND_SCRIPT: scriptFile, DND_HEARD: heardFile } = process.env;
const hear = (what) => fs.appendFileSync(heardFile, `${JSON.stringify(what)}\n`);
const out = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const { command, args: toolArgs, env } = JSON.parse(fs.readFileSync(after('--mcp-config'), 'utf8')).mcpServers.dm;
const tools = spawn(command, toolArgs, { env: { ...process.env, ...env }, stdio: ['pipe', 'pipe', 'inherit'] });
const waiting = new Map();
readline.createInterface({ input: tools.stdout }).on('line', (l) => { const m = JSON.parse(l); waiting.get(m.id)?.(m.result); });
let id = 0;
const ask = (method, params) => new Promise((done) => { waiting.set(++id, done); tools.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`); });

hear({ args, briefing: fs.readFileSync(after('--system-prompt-file'), 'utf8'), secretFileMode: fs.statSync(after('--system-prompt-file')).mode & 0o777, key: process.env.ANTHROPIC_API_KEY ?? null });
await ask('initialize', {});

async function write(text, slowly) {
  out({ type: 'stream_event', event: { type: 'content_block_start' } });
  for (const piece of text.match(/.{1,12}/gs) ?? []) {
    out({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: piece } } });
    if (slowly) await wait(slowly);
  }
  out({ type: 'stream_event', event: { type: 'content_block_stop' } });
}

// A turn is a list of things to do: text to write, { tool: [name, input] }, { wait: ms },
// { slow: text }, { fail: why } or { die: why }.
let turns = Promise.resolve();
readline.createInterface({ input: process.stdin }).on('line', (line) => {
  turns = turns.then(async () => {
    hear({ said: JSON.parse(line).message.content });
    const script = JSON.parse(fs.readFileSync(scriptFile, 'utf8'));
    const turn = script.shift() ?? ['[Narrator] What do you do?'];
    fs.writeFileSync(scriptFile, JSON.stringify(script));
    for (const step of turn) {
      if (typeof step === 'string') await write(step);
      else if (step.slow) await write(step.slow, 60);
      else if (step.wait) await wait(step.wait);
      else if (step.tool) hear({ tool: step.tool[0], result: await ask('tools/call', { name: step.tool[0], arguments: step.tool[1] ?? {} }) });
      else if (step.die) { process.stderr.write(step.die); process.exit(1); }
      else if (step.fail) return out({ type: 'result', is_error: true, result: step.fail });
    }
    return out({ type: 'result', is_error: false, result: '' });
  });
}).on('close', () => process.exit());
