// Runs the real server and the real DM command against a throwaway campaigns folder.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = path.join(import.meta.dirname, '..');
export const SECRET = 'THE-BAKER-IS-THE-DRAGON';

const hero = (id, name, colour) => ({
  id, name, colour, kind: 'Goblin', role: 'inventor', about: `${name} is brave, mostly.`,
  abilities: { strength: 0, dexterity: 2, constitution: 1, intelligence: 3, wisdom: 0, charisma: -1 },
  hearts: 10, maxHearts: 10, armour: 13,
  moves: [
    { name: 'Spark Wrench', what: 'Bonk a baddie.', roll: 'Roll a d20 and add 4.' },
    { name: 'Smoke Bomb', what: 'Poof, hidden.', roll: 'Roll a d20 and add 2.' },
  ],
  items: ['Rope', 'Jam sandwich'],
});

export const campaign = () => ({
  title: 'The Candy Volcano',
  overview: 'Something is making the volcano burp toffee.',
  food: { goal: 5 },
  heroes: [hero('pip', 'Pip', '#b3541e'), hero('luma', 'Luma', '#6a4fb3'), hero('brock', 'Brock', '#1f7a5c')],
  scene: {
    title: 'Smoke on the hill',
    blocks: [{ speaker: 'Narrator', text: 'The ground wobbles.' }, { speaker: 'Old Tam', text: 'Not again!' }],
    ideas: ['Climb the hill', 'Ask Old Tam'],
  },
});

export const scene2 = () => ({
  title: 'The toffee river',
  blocks: [{ speaker: 'Narrator', text: 'Pip slips and lands in toffee.' }],
  ideas: ['Lick a way out', 'Call for help'],
  heroUpdates: [{ id: 'pip', hearts: -2, addItems: ['Toffee boots'], removeItems: ['Rope'] }],
});

export class Table {
  constructor() {
    this.dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dnd-table-'));
    this.env = { ...process.env, DND_CAMPAIGNS: this.dir, PORT: '0', DND_HAIRBALLS: '0' };
  }

  async start() {
    this.server = spawn(process.execPath, ['server.js'], { cwd: root, env: this.env, stdio: ['ignore', 'pipe', 'inherit'] });
    this.url = await new Promise((resolve, reject) => {
      this.server.stdout.on('data', (d) => {
        const found = /http:\/\/localhost:\d+/.exec(String(d));
        if (found) resolve(found[0]);
      });
      this.server.on('exit', (code) => reject(new Error(`server stopped: ${code}`)));
    });
    this.env.PORT = new URL(this.url).port; // a restart comes back at the same address
    return this;
  }

  async stop() {
    const gone = new Promise((r) => this.server.once('exit', r));
    this.server.kill();
    await gone;
  }

  async close() {
    await this.stop();
    fs.rmSync(this.dir, { recursive: true });
  }

  dm(args, input) {
    const r = spawnSync(process.execPath, ['scripts/dm.js', ...args], { cwd: root, env: this.env, encoding: 'utf8', input: input === undefined ? '' : JSON.stringify(input) });
    return { ok: r.status === 0, out: r.stdout, err: r.stderr };
  }

  createCampaign() {
    const r = this.dm(['new', 'candy'], campaign());
    if (!r.ok) throw new Error(r.err);
    fs.writeFileSync(path.join(this.dir, 'candy', 'dm', 'secrets.md'), SECRET);
  }

  // Pip, Luma and Brock as cats, each with 6 hearts and nine lives.
  createCats() {
    this.createCampaign();
    const r = this.dm(['cats'], { pip: 6, luma: 6, brock: 6 });
    if (!r.ok) throw new Error(r.err);
  }

  async restart(env) {
    await this.stop();
    Object.assign(this.env, env);
    await this.start();
  }

  move(hero, x, y, map = 'forest') {
    return fetch(`${this.url}/api/move`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ map, hero, x, y }) }).then((r) => r.json());
  }

  board() {
    return fetch(`${this.url}/api/table`).then((r) => r.json());
  }

  turns() {
    const dir = path.join(this.dir, 'candy', 'turns');
    return fs.existsSync(dir) ? fs.readdirSync(dir) : [];
  }

  state() {
    return fetch(`${this.url}/api/state`).then((r) => r.json());
  }

  send(body, type = 'application/json') {
    return fetch(`${this.url}/api/turn`, { method: 'POST', headers: { 'Content-Type': type }, body: JSON.stringify(body) });
  }
}

export const turn = (over = {}) => ({
  campaign: 'candy', scene: 1, submissionId: 'submission-1', note: '',
  heroes: ['pip', 'luma', 'brock'].map((id) => ({ id, did: `${id} runs`, rolls: [{ die: 20, result: 14 }], hearts: 10, items: ['Rope', 'Jam sandwich'] })),
  ...over,
});

export const MAP_SECRET = 'A DOG SLEEPS HERE';
export const map = () => ({
  title: 'Home camp',
  rows: ['TTTTTTTT', 'T..,,..~', 'T.ks#.~~', 'TTPTTTs~'],
  objects: [{ type: 'den', x: 2, y: 1.6 }],
  labels: [{ text: "Warriors' <Den>", x: 3, y: 2 }],
  secrets: [{ text: MAP_SECRET, x: 5, y: 2 }],
});
// A corridor with a corner, a side room behind trees, and a pond.
//   columns A to I, rows 1 to 7
export const forest = () => ({
  title: 'Dark forest', hidden: true,
  rows: [
    'TTTTTTTTT',
    'T.......T',
    'TTTTTTT.T',
    'T..TTTT.T',
    'T..TTTT.T',
    'T.....~.T',
    'TTTTTTTTT',
  ],
});
export const wordSearch = () => ({
  type: 'wordsearch', title: 'Herb hunt', intro: 'Find the herbs.',
  words: ['CATMINT', 'THYME', 'MOSS', 'FENNEL', 'DAISY', 'CLOVER'], secret: { word: 'HONEY', clue: 'Bees make it.' },
});
export const tiles = () => ({
  type: 'tiles', title: 'Muddled message', intro: 'Fix it.',
  words: [{ word: 'LOOK', clue: 'Use your eyes' }, { word: 'UNDER', clue: 'Not over' }, { word: 'LEDGE', clue: 'A rocky shelf' }],
});
export const jigsaw = () => {
  const { secrets, ...picture } = map();
  return { type: 'jigsaw', title: 'Torn picture', intro: 'What is it?', cols: 4, rows: 2, picture };
};

export const code = () => ({ type: 'code', title: 'Paw code', intro: 'Crack it.', message: 'FOLLOW THE SMELL OF CHEESE', clue: 'It is about dinner.', given: 3 });
export const logic = () => ({
  type: 'logic', title: 'Who licked it?', intro: 'Work it out.', question: 'Who licked the sardine?',
  groups: [
    { name: 'Kitten', items: ['Dot', 'Fig', 'Moth'] },
    { name: 'Snack', items: ['sardine', 'cheese', 'cricket'] },
    { name: 'Nap spot', items: ['log', 'box', 'hat'] },
  ],
  clues: [
    { text: 'Dot cannot stand fish or cheese.', rule: ['is', 'Dot', 'cricket'] },
    { text: 'The sardine licker naps in a box.', rule: ['is', 'sardine', 'box'] },
    { text: 'Fig has never fitted in a box.', rule: ['not', 'Fig', 'box'] },
    { text: 'Dot naps on a log.', rule: ['is', 'Dot', 'log'] },
  ],
});
