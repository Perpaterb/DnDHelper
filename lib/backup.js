// Saves game progress to GitHub when the family asks. It uses the backup script beside the
// campaigns folder, so a copy playing with other campaigns can never touch the real ones.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const SAVED = ['campaigns', 'characters'];

export class Backup {
  constructor(campaigns) {
    this.folder = path.dirname(campaigns);
    this.script = path.join(this.folder, 'scripts', 'backup.sh');
    this.busy = null;
  }

  #run(file, args, timeout = 90_000) {
    return new Promise((done) => execFile(file, args, { cwd: this.folder, timeout, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } }, (error, out) => done(error ? null : out.trim())));
  }

  async view() {
    if (!fs.existsSync(this.script)) return { available: false };
    const git = (...args) => this.#run('git', args, 10_000);
    const branch = await git('rev-parse', '--abbrev-ref', 'HEAD');
    const sent = `refs/remotes/origin/${branch}`;
    const [last, unsaved, unsent] = await Promise.all([
      git('log', '-1', '--format=%cI', sent, '--', ...SAVED),
      git('status', '--porcelain', '--', ...SAVED),
      git('rev-list', '--count', `${sent}..HEAD`, '--', ...SAVED),
    ]);
    return { available: true, last: last || null, waiting: unsaved !== '' || unsent !== '0' };
  }

  // Two presses at once are one backup.
  async save() {
    this.busy ??= this.#run(this.script, []).finally(() => { this.busy = null; });
    const saved = (await this.busy) !== null;
    return { saved, ...await this.view() };
  }
}
