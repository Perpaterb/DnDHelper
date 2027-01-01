#!/usr/bin/env node
// The DM's side of the table. See docs/dm-guide.md for the JSON each command expects.
import fs from 'node:fs';
import path from 'node:path';
import { Store, StoreError } from '../lib/store.js';

const store = new Store(process.env.DND_CAMPAIGNS ?? path.join(import.meta.dirname, '..', 'campaigns'));
const [command, ...args] = process.argv.slice(2);

function stdin() {
  try {
    return JSON.parse(fs.readFileSync(0, 'utf8'));
  } catch (e) {
    throw new StoreError(`could not read JSON from standard input: ${e.message}`);
  }
}

const commands = {
  status: () => console.log(JSON.stringify(store.status(), null, 2)),
  list: () => console.log(store.list().join('\n') || 'No campaigns yet'),
  use: () => {
    store.use(args[0]);
    console.log(`Now playing ${args[0]}`);
  },
  new: () => {
    store.create(args[0], stdin());
    console.log(`Created ${args[0]}. Keep secrets in ${path.join(store.dir(args[0]), 'dm')}`);
  },
  scene: () => console.log(`Published scene ${store.publishScene(stdin(), { force: args.includes('--force') })}`),
};

try {
  if (!Object.hasOwn(commands, command ?? '')) throw new StoreError('usage: dm.js status | list | use <name> | new <name> < campaign.json | scene [--force] < scene.json');
  commands[command]();
} catch (e) {
  if (!(e instanceof StoreError)) throw e;
  console.error(`Not done: ${e.message}`);
  process.exitCode = 1;
}
