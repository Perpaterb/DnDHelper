#!/usr/bin/env node
// The DM's side of the table. See docs/dm-guide.md for the JSON each command expects.
import fs from 'node:fs';
import path from 'node:path';
import { Store, StoreError, validateMap, validatePuzzle } from '../lib/store.js';
import { renderMap, toPng } from '../lib/map.js';
import { makeMaze } from '../lib/maze.js';
import { makePuzzle } from '../lib/puzzles.js';

const store = new Store(process.env.DND_CAMPAIGNS ?? path.join(import.meta.dirname, '..', 'campaigns'));
const [command, ...args] = process.argv.slice(2);

function stdin() {
  try {
    return JSON.parse(fs.readFileSync(0, 'utf8'));
  } catch (e) {
    throw new StoreError(`could not read JSON from standard input: ${e.message}`);
  }
}

const force = args.includes('--force');
const draw = (map, seed) => toPng(renderMap(map.drawing, seed), map.width, map.height);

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
  scene: () => console.log(`Published scene ${store.publishScene(stdin(), { force })}`),
  food: () => {
    store.setFood(stdin());
    console.log('Food meter updated');
  },
  maze: () => {
    const [cols, rows] = args.slice(0, 2).map(Number);
    if (![cols, rows].every((v) => Number.isInteger(v) && v % 2 === 1 && v >= 7) || cols > 59 || rows > 39) throw new StoreError('maze needs two odd numbers, such as: maze 31 17 my-seed');
    console.log(JSON.stringify(makeMaze(cols, rows, args[2] ?? 'maze'), null, 2));
  },
  map: async () => {
    const input = stdin();
    const map = validateMap(input);
    store.publish('maps', args[0], { shown: { title: map.title }, secret: input, png: await draw(map, args[0]) }, { force });
    console.log(`Published map ${args[0]}, ${map.width} by ${map.height} pixels`);
  },
  puzzle: async () => {
    const input = stdin();
    const puzzle = validatePuzzle(input);
    const made = makePuzzle(puzzle, Math.random);
    if (!made) throw new StoreError('those words do not fit, so use fewer words or a bigger size');
    const { type, title, intro } = puzzle;
    const png = puzzle.picture && await draw(puzzle.picture, args[0]);
    store.publish('puzzles', args[0], { shown: { type, title, intro, ...made.shown }, secret: { ...input, answer: made.answer }, png }, { force });
    console.log(`Published puzzle ${args[0]}`);
  },
};

try {
  if (!Object.hasOwn(commands, command ?? '')) throw new StoreError('usage: dm.js status | list | use <name> | new <name> < campaign.json | scene [--force] < scene.json | food < food.json | maze <cols> <rows> [seed] | map <name> [--force] < map.json | puzzle <name> [--force] < puzzle.json');
  await commands[command]();
} catch (e) {
  if (!(e instanceof StoreError)) throw e;
  console.error(`Not done: ${e.message}`);
  process.exitCode = 1;
}
