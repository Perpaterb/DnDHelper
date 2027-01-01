#!/usr/bin/env node
// Everything the live DM can do, as tools spoken over standard input and output (MCP).
// It can change the game through the same rules as everyone else, and nothing more:
// there is no tool for reading files, writing files or running programs.
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { CREATURES, DICE, Store, StoreError } from '../lib/store.js';
import { PHASES } from '../lib/talk.js';
import { VOICES } from '../lib/voices.js';
import { parseSquare } from '../lib/table.js';

const store = new Store(process.env.DND_CAMPAIGNS ?? path.join(import.meta.dirname, '..', 'campaigns'));

const str = (description, more = {}) => ({ type: 'string', description, ...more });
const int = (description) => ({ type: 'integer', description });
const list = (items, description) => ({ type: 'array', items, description });
const obj = (properties, required = [], description) => ({ type: 'object', properties, required, additionalProperties: false, ...(description && { description }) });
const words = (description) => list({ type: 'string' }, description);

const updates = list(obj({
  id: str('Hero id'),
  hearts: int('A change, such as -2 or 3, not a total'),
  lives: int('Magic only. The app takes lives by itself at zero hearts'),
  sleepy: int('Magic only, such as -3'),
  nap: { type: 'boolean', description: 'True when the cat naps: wakes fresh with 2 hearts back' },
  addItems: words('Food starts with "Food: ", such as "Food: mouse"'),
  removeItems: words('Spelled exactly as in the bag'),
  deliverFood: { type: 'boolean', description: 'True puts all of this hero\'s food on the Food Stone. Do not also remove the food' },
}, ['id']), 'Only what changes');
const blocks = list(obj({ speaker: str('Narrator, or who is talking. Never a hero'), text: str('What is told or said') }, ['speaker', 'text']));
const ideas = words('2 to 4 things they could do');

const tools = {
  look: [
    'Everything about the game right now: heroes, scene, characters, and the whole map on the table with secrets and unseen creatures.',
    obj({}), () => ({ ...store.status(), table: store.tableStatus() })],
  scene: [
    'Start a new scene on the left of the page: a new place, or a big change. Makes every cat one sleepier. Do not repeat its words in the chat.',
    obj({ title: str('Short title'), blocks, ideas, heroUpdates: updates, deliverFood: words('Ids of heroes putting their food on the Food Stone'), stinkShield: int('How much stink magic hides. 999 for all, 0 when it wears off') }, ['title', 'blocks', 'ideas']),
    (a) => `Scene ${store.publishScene(a)} is showing`],
  heroes: ['Change hearts, items, food or naps. The page tells the players what changed.', obj({ updates }, ['updates']), (a) => store.changeHeroes(a.updates)],
  phase: [
    'Set the phase. In a fight, give the order once, then call again with the next turn each time someone has finished.',
    obj({ phase: str('', { enum: PHASES }), order: words('Fight only: hero ids and creature names, in turn order'), turn: str('Fight only: whose turn it is now') }, ['phase']),
    (a) => store.setPhase(a)],
  ask_rolls: [
    'Show a box for each dice roll you are waiting for. Then stop and wait for the players to roll real dice.',
    obj({ rolls: list(obj({ hero: str('Hero id'), die: { type: 'integer', enum: DICE }, why: str('Finishes the sentence "Roll a d20 ...", such as "to sneak past the goose"') }, ['hero', 'die', 'why'])) }, ['rolls']),
    (a) => { store.askRolls(a.rolls); return 'The boxes are showing'; }],
  character: [
    'Keep the Characters tab up to date. Use it BEFORE someone new first speaks, and when the heroes find something out. Players read this, so only what they already know.',
    obj({ name: str('As the heroes know them'), about: str('One line: who they are, as far as the heroes can tell'), learned: words('New facts the heroes have just found out'), voice: str('For someone new: a voice nobody else has that suits them. The family can change it', { enum: VOICES.map((v) => v.id) }) }, ['name']),
    (a) => store.describeCharacter(a)],
  map: [
    'Change the map on the table. Squares look like F7.',
    obj({
      action: str('show a map, move a hero, put or move a creature, remove a creature, put a box, take a box away (unbox), reveal squares', { enum: ['show', 'move', 'creature', 'remove', 'box', 'unbox', 'reveal'] }),
      map: str('Map id. For show, or to set something up on a map that is not out yet'),
      square: str('Where. For show, where the heroes gather. For reveal, a square or "all"'),
      hero: str('For move'),
      jump: { type: 'boolean', description: 'For move: swim, climb or fly instead of walking' },
      id: str('Creature id, lowercase with dashes'),
      type: str('Creature type', { enum: CREATURES }),
      name: str('Creature name, shown to players when seen'),
      reach: int('For reveal: squares around it'),
    }, ['action']),
    (a) => {
      const at = (square) => { const found = parseSquare(square); if (!found) throw new StoreError(`no such square: ${square}`); return found; };
      const done = {
        show: () => store.showMap(a.map, a.square),
        move: () => store.moveHero({ hero: a.hero, ...at(a.square) }, { jump: a.jump === true }),
        creature: () => store.placeCreature(a.id, a.square, a.type, a.name, a.map),
        remove: () => store.removeCreature(a.id, a.map),
        box: () => store.placeBox(a.square, a.map),
        unbox: () => store.placeBox(a.square, a.map, { remove: true }),
        reveal: () => store.reveal(a.square, a.reach),
      };
      if (!Object.hasOwn(done, a.action)) throw new StoreError('no such action');
      const result = done[a.action]();
      const { heroes, creatures } = store.tableStatus();
      return { ...(result && { result }), heroes, creatures };
    }],
  remember: [
    'Write something in your private notes for later sessions: promises, names, jokes, secrets, loose ends, what villains are up to.',
    obj({ note: str('One or two sentences') }, ['note']), (a) => { store.remember(a.note); return 'Noted'; }],
  hairball: ['Make a cat cough up a hairball, when the moment is too good to miss. Usually they happen by themselves.', obj({ hero: str('Hero id') }, ['hero']), (a) => store.makeHairball(a.hero)],
  new_campaign: [
    'Create the campaign once the family has agreed the heroes and the idea. Only when planning a new campaign.',
    obj({
      id: str('Short folder name, lowercase with dashes'),
      title: str('Title'),
      overview: str('Two or three spoiler-free sentences'),
      heroes: list(obj({
        id: str('lowercase with dashes'), name: str('Hero name, never a real name'), kind: str('Cat, goblin, robot...'), role: str(''), about: str('One or two fun sentences'), colour: str('Such as #b3541e'),
        abilities: obj(Object.fromEntries(['strength', 'dexterity', 'constitution', 'intelligence', 'wisdom', 'charisma'].map((k) => [k, int('Bonus, -1 to 3')])), ['strength', 'dexterity', 'constitution', 'intelligence', 'wisdom', 'charisma']),
        hearts: int('About 10. Cats with nine lives get 5 to 7'), maxHearts: int('Same as hearts'), armour: int('About 11 to 15'), lives: int('Only for cats: 9'),
        moves: list(obj({ name: str(''), what: str(''), roll: str('Plain words: "Roll a d20 and add 4."') }, ['name', 'what', 'roll']), '2 to 4'), items: words(''),
      }, ['id', 'name', 'kind', 'role', 'about', 'colour', 'abilities', 'hearts', 'maxHearts', 'armour', 'moves', 'items'])),
      scene: obj({ title: str(''), blocks, ideas }, ['title', 'blocks', 'ideas'], 'The opening scene'),
      foodGoal: int('Only if the quest is about collecting food'),
      secrets: str('Your private plan: villains, twists, places, rewards. The players never see it'),
    }, ['id', 'title', 'overview', 'heroes', 'scene', 'secrets']),
    ({ id, secrets, foodGoal, ...campaign }) => {
      if (!store.planning()) throw new StoreError('a campaign is already being played');
      if (typeof secrets !== 'string' || !secrets.trim()) throw new StoreError('secrets are needed');
      store.create(id, { ...campaign, ...(foodGoal && { food: { goal: foodGoal } }) });
      fs.writeFileSync(path.join(store.dir(id), 'dm', 'secrets.md'), `${secrets.trim()}\n`);
      return 'The campaign is showing. Say hello from the first scene, and set the phase.';
    }],
};

const answers = {
  initialize: (p) => ({ protocolVersion: p?.protocolVersion ?? '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'dm', version: '1' } }),
  ping: () => ({}),
  'tools/list': () => ({ tools: Object.entries(tools).map(([name, [description, inputSchema]]) => ({ name, description, inputSchema })) }),
  'tools/call': ({ name, arguments: input = {} }) => {
    try {
      if (!Object.hasOwn(tools, name)) throw new StoreError(`no such tool: ${name}`);
      const result = tools[name][2](input);
      return { content: [{ type: 'text', text: typeof result === 'string' ? result : JSON.stringify(result) }] };
    } catch (e) {
      // The DM is told what was wrong and can try again.
      if (!(e instanceof StoreError)) console.error(e);
      return { content: [{ type: 'text', text: `Not done: ${e.message}` }], isError: true };
    }
  },
};

readline.createInterface({ input: process.stdin }).on('line', (line) => {
  let message;
  try { message = JSON.parse(line); } catch { return; }
  if (message.id === undefined) return; // a notification
  const answer = Object.hasOwn(answers, message.method ?? '')
    ? { result: answers[message.method](message.params) }
    : { error: { code: -32601, message: 'Method not found' } };
  process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id: message.id, ...answer })}\n`);
});
