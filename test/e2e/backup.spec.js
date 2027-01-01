import { test, expect } from '@playwright/test';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

test('US-009: a backup sends campaigns, and only game progress, to the remote', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dnd-backup-'));
  const work = path.join(dir, 'work');
  const remote = path.join(dir, 'remote.git');
  const git = (...args) => execFileSync('git', ['-C', work, ...args], { encoding: 'utf8' });
  const saved = () => execFileSync('git', ['-C', remote, 'ls-tree', '-r', '--name-only', 'main'], { encoding: 'utf8' }).trim().split('\n');
  const backup = () => spawnSync(path.join(work, 'scripts/backup.sh'), { encoding: 'utf8' });
  try {
    execFileSync('git', ['init', '-q', '--bare', '-b', 'main', remote]);
    fs.mkdirSync(path.join(work, 'scripts'), { recursive: true });
    fs.mkdirSync(path.join(work, 'campaigns/candy/dm'), { recursive: true });
    execFileSync('git', ['init', '-q', '-b', 'main', work]);
    git('config', 'user.name', 'Test');
    git('config', 'user.email', 'test@example.com');
    git('remote', 'add', 'origin', remote);
    fs.copyFileSync(path.join(import.meta.dirname, '../../scripts/backup.sh'), path.join(work, 'scripts/backup.sh'));
    fs.writeFileSync(path.join(work, 'campaigns/candy/heroes.json'), '[]');
    fs.writeFileSync(path.join(work, 'campaigns/candy/dm/story-so-far.md'), 'notes');
    fs.mkdirSync(path.join(work, 'characters'));
    fs.writeFileSync(path.join(work, 'characters/pip.json'), '{}');
    fs.writeFileSync(path.join(work, 'unfinished.txt'), 'x');
    expect(backup().status).toBe(0);
    expect(saved()).toEqual(['campaigns/candy/dm/story-so-far.md', 'campaigns/candy/heroes.json', 'characters/pip.json']);

    // A failed push is reported, and the next backup catches up.
    fs.renameSync(remote, `${remote}.away`);
    fs.writeFileSync(path.join(work, 'campaigns/candy/new.json'), '{}');
    expect(backup().status).not.toBe(0);
    fs.renameSync(`${remote}.away`, remote);
    expect(backup().status).toBe(0);
    expect(saved()).toContain('campaigns/candy/new.json');
  } finally {
    fs.rmSync(dir, { recursive: true });
  }
});
