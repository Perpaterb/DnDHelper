// Keeps one live DM running behind the page: Claude Code without its usual tools, given only
// the game's own. Everything worth keeping is in the campaign's files, so a new session can
// pick up from any point.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { briefing, opening, reply } from './dm-brief.js';
import { partsSoFar, spokenParts } from './talk.js';

const tools = path.join(import.meta.dirname, '..', 'scripts', 'dm-tools.js');
const NUDGE = 'The players could not see any of that, because nothing started with a name tag such as [Narrator]. Say it again for the players, with name tags.';

export class DmSession {
  #child = null;
  #folder = null;
  #raw = '';
  #spoke = false;
  #nudged = false;
  #timer = null;

  constructor(store, { command = 'claude', model = 'opus', patience = 180_000 } = {}) {
    Object.assign(this, { store, command, model, patience });
    this.status = 'off'; // off, thinking, ready or stopped
    this.problem = null;
    this.talking = null;
  }

  view() {
    return { status: this.status, problem: this.problem, soFar: this.status === 'thinking' ? partsSoFar(this.#raw) : [] };
  }

  get running() {
    return this.status === 'thinking' || this.status === 'ready';
  }

  start() {
    this.stop();
    const { store } = this;
    this.talking = store.chat().talking;
    // Holds the DM's secrets, so only this user can read it, and it goes when the session does.
    this.#folder = fs.mkdtempSync(path.join(os.tmpdir(), 'dm-session-'));
    const file = (name, words) => { const at = path.join(this.#folder, name); fs.writeFileSync(at, words, { mode: 0o600 }); return at; };
    const config = { mcpServers: { dm: { command: process.execPath, args: [tools], env: { DND_CAMPAIGNS: store.root, DND_ACTIVE: this.talking } } } };
    const { ANTHROPIC_API_KEY, ANTHROPIC_AUTH_TOKEN, CLAUDECODE, ...env } = process.env; // use the normal login
    const child = spawn(this.command, [
      '-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--include-partial-messages', '--verbose',
      '--model', this.model, '--effort', 'low',
      '--tools', '', '--strict-mcp-config', '--mcp-config', file('tools.json', JSON.stringify(config)),
      '--allowedTools', 'mcp__dm', '--permission-mode', 'dontAsk',
      '--setting-sources', '', '--disable-slash-commands', '--no-session-persistence',
      '--system-prompt-file', file('briefing.md', briefing(store)),
    ], { cwd: this.#folder, env: { ...env, CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1', ENABLE_TOOL_SEARCH: 'false' }, stdio: ['pipe', 'pipe', 'pipe'] });
    this.#child = child;
    this.problem = null;
    let complaint = '';
    const mine = (then) => (...args) => { if (this.#child === child) then(...args); };
    child.stdin.on('error', () => {}); // the exit below explains it
    child.stderr.on('data', (d) => { complaint = (complaint + d).slice(-500); });
    child.on('error', mine((e) => this.#halt(e.code === 'ENOENT' ? 'Claude Code was not found on this computer.' : e.message)));
    child.on('exit', mine(() => this.#halt(complaint.trim() || 'The DM stopped.')));
    readline.createInterface({ input: child.stdout }).on('line', mine((line) => {
      let event;
      try { event = JSON.parse(line); } catch { return; }
      this.#hear(event);
    }));
    this.#nudged = false;
    this.#tell(opening(store));
  }

  // For a player's message that has already been saved.
  answer(message) {
    this.#nudged = false;
    this.#tell(reply(this.store, message));
  }

  #tell(text) {
    this.status = 'thinking';
    this.#spoke = false;
    this.#raw = '';
    this.#wait();
    this.#child.stdin.write(`${JSON.stringify({ type: 'user', message: { role: 'user', content: text } })}\n`);
  }

  #wait() {
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => this.#halt('The DM went quiet for too long.'), this.patience);
  }

  #hear(event) {
    if (this.status === 'thinking') this.#wait();
    const inner = event.type === 'stream_event' ? event.event : null;
    if (inner?.type === 'content_block_start') this.#raw = '';
    if (inner?.type === 'content_block_delta' && inner.delta.type === 'text_delta') this.#raw += inner.delta.text;
    if (inner?.type === 'content_block_stop') this.#keep();
    if (event.type !== 'result') return;
    this.#keep();
    if (event.is_error) return this.#halt(String(event.result ?? event.errors?.join(' ') ?? 'Something went wrong.').slice(0, 300));
    if (!this.#spoke && !this.#nudged) {
      this.#nudged = true;
      return this.#tell(NUDGE);
    }
    if (!this.#spoke) return this.#halt('The DM got muddled and said nothing.');
    clearTimeout(this.#timer);
    this.status = 'ready';
  }

  // Each finished piece is saved straight away, so hearts and scenes that follow come after it.
  #keep() {
    const parts = spokenParts(this.#raw);
    this.#raw = '';
    if (!parts.length) return;
    this.#spoke = true;
    this.store.dmSays(parts);
  }

  #halt(problem) {
    this.stop();
    this.status = 'stopped';
    this.problem = problem;
  }

  stop() {
    clearTimeout(this.#timer);
    const child = this.#child;
    this.#child = null;
    this.status = 'off';
    this.#raw = '';
    child?.kill();
    if (this.#folder) fs.rmSync(this.#folder, { recursive: true, force: true });
    this.#folder = null;
  }
}
