// Campaign files on disk. Both the web server and the DM command line go through here,
// so there is one set of rules for what counts as a valid hero, scene or turn.
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { OBJECTS, SQUARE, TERRAIN } from './map.js';
import { canWalk, findPath } from './maze.js';
import { decode, encodeShown } from './png.js';
import { parseSquare, sight, squareName } from './table.js';
import { LIVES, YAWNING, isCat, isFood, loseLife, rollHairball, takeNap, tire } from './cats.js';
import { checkLogic } from './puzzles.js';

export const ABILITIES = ['strength', 'dexterity', 'constitution', 'intelligence', 'wisdom', 'charisma'];
export const CREATURES = ['cat', 'dog', 'human', 'bird', 'mystery'];
const SIGHT = 5; // squares a hero can see on a map that starts hidden
export const DICE = [4, 6, 8, 10, 12, 20, 100];

export class StoreError extends Error {
  constructor(message, code = 'invalid') {
    super(message);
    this.code = code;
  }
}

const check = (ok, message) => {
  if (!ok) throw new StoreError(message);
};
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isInt = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;

function text(value, name, max = 4000) {
  check(typeof value === 'string' && value.trim(), `${name} is required`);
  check(value.length <= max, `${name} is too long (max ${max} characters)`);
  return value.trim();
}

function onlyKeys(object, allowed, name) {
  check(isObject(object), `${name} must be an object`);
  const extra = Object.keys(object).filter((k) => !allowed.includes(k));
  // A stray field such as "secret" must be stopped here, not published to the players.
  check(extra.length === 0, `${name} has unknown fields: ${extra.join(', ')}`);
}

function itemList(value, name) {
  check(Array.isArray(value) && value.length <= 50, `${name} must be a list of up to 50 items`);
  return value.map((item) => text(item, `${name} entry`, 100));
}

function slugOk(slug) {
  return typeof slug === 'string' && /^[a-z0-9][a-z0-9-]{0,59}$/.test(slug);
}

export function validateHero(hero) {
  onlyKeys(hero, ['id', 'name', 'kind', 'role', 'about', 'colour', 'abilities', 'hearts', 'maxHearts', 'armour', 'moves', 'items', 'lives', 'sleepy', 'boxesSat'], 'hero');
  check(slugOk(hero.id), 'hero id must be lowercase letters, numbers and dashes');
  check(/^#[0-9a-f]{6}$/i.test(hero.colour), `${hero.id}: colour must look like #aa3366`);
  onlyKeys(hero.abilities, ABILITIES, `${hero.id} abilities`);
  for (const a of ABILITIES) check(isInt(hero.abilities[a], -5, 10), `${hero.id}: ${a} must be a bonus from -5 to 10`);
  check(isInt(hero.maxHearts, 1, 200), `${hero.id}: maxHearts must be 1 to 200`);
  check(isInt(hero.hearts, 0, hero.maxHearts), `${hero.id}: hearts must be 0 to ${hero.maxHearts}`);
  check(isInt(hero.armour, 1, 30), `${hero.id}: armour must be 1 to 30`);
  check(Array.isArray(hero.moves) && hero.moves.length >= 2 && hero.moves.length <= 4, `${hero.id}: needs 2 to 4 moves`);
  check(hero.lives === undefined || isInt(hero.lives, 1, LIVES), `${hero.id}: lives must be 1 to ${LIVES}`);
  check(isCat(hero) || (hero.sleepy === undefined && hero.boxesSat === undefined), `${hero.id}: only cats, who have lives, get sleepy or sit in boxes`);
  check(isInt(hero.sleepy ?? 0, 0, YAWNING) && isInt(hero.boxesSat ?? 0, 0, 1e6), `${hero.id}: sleepy must be 0 to ${YAWNING}`);
  return {
    id: hero.id,
    name: text(hero.name, 'hero name', 40),
    kind: text(hero.kind, 'hero kind', 60),
    role: text(hero.role, 'hero role', 60),
    about: text(hero.about, 'hero about', 400),
    colour: hero.colour,
    abilities: Object.fromEntries(ABILITIES.map((a) => [a, hero.abilities[a]])),
    hearts: hero.hearts,
    maxHearts: hero.maxHearts,
    armour: hero.armour,
    moves: hero.moves.map((m) => {
      onlyKeys(m, ['name', 'what', 'roll'], `${hero.id} move`);
      return { name: text(m.name, 'move name', 60), what: text(m.what, 'move what', 300), roll: text(m.roll, 'move roll', 200) };
    }),
    items: itemList(hero.items, `${hero.id} items`),
    ...(isCat(hero) && { lives: hero.lives, sleepy: hero.sleepy ?? 0, boxesSat: hero.boxesSat ?? 0 }),
  };
}

function validateFood(food) {
  onlyKeys(food, ['goal', 'delivered', 'stinkShield'], 'food');
  const { goal, delivered = 0, stinkShield = 0 } = food;
  check(isInt(goal, 1, 999), 'food goal must be 1 to 999');
  check(isInt(delivered, 0, 9999), 'food delivered must be a whole number');
  check(isInt(stinkShield, 0, 999), 'stinkShield must be 0 to 999');
  return { goal, delivered, stinkShield };
}

// Returns the part that may be drawn and the DM's secret notes, kept apart from here on.
export function validateMap(input) {
  onlyKeys(input, ['title', 'rows', 'objects', 'labels', 'secrets', 'hidden'], 'map');
  check(input.hidden === undefined || typeof input.hidden === 'boolean', 'hidden must be true or false');
  const { rows, objects = [], labels = [], secrets = [] } = input;
  check(Array.isArray(rows) && rows.length >= 4 && rows.length <= 40, 'a map needs 4 to 40 rows');
  const width = rows[0]?.length;
  check(isInt(width, 4, 60) && rows.every((row) => typeof row === 'string' && row.length === width), 'map rows must all be the same length, 4 to 60');
  const odd = [...rows.join('')].find((c) => !Object.hasOwn(TERRAIN, c));
  check(!odd, `unknown map letter "${odd}"`);
  const number = (v, min, max) => typeof v === 'number' && v >= min && v <= max;
  const list = (value, name, keys, each) => {
    check(Array.isArray(value) && value.length <= 200, `${name} must be a list`);
    return value.map((v) => {
      onlyKeys(v, ['x', 'y', ...keys], name);
      check(number(v.x, 0, width) && number(v.y, 0, rows.length), `${name}: x and y must be on the map`);
      check(v.size === undefined || number(v.size, 0.2, 12), `${name}: size must be 0.2 to 12`);
      return { x: v.x, y: v.y, ...(v.size && { size: v.size }), ...each(v) };
    });
  };
  return {
    title: text(input.title, 'map title', 100),
    hidden: input.hidden === true,
    drawing: {
      rows,
      objects: list(objects, 'map objects', ['type', 'size', 'turn'], (o) => {
        check(OBJECTS.includes(o.type), `unknown map object "${o.type}"`);
        check(o.turn === undefined || number(o.turn, -360, 360), 'map objects: turn must be degrees');
        return { type: o.type, turn: o.turn ?? 0 };
      }),
      labels: list(labels, 'map labels', ['text', 'size'], (l) => ({ text: text(l.text, 'label', 60) })),
    },
    secrets: list(secrets, 'map secrets', ['text'], (x) => ({ text: text(x.text, 'secret', 400) })),
    width: width * SQUARE,
    height: rows.length * SQUARE,
  };
}

const PUZZLE_KEYS = { wordsearch: ['words', 'secret', 'size', 'hard'], tiles: ['words'], jigsaw: ['cols', 'rows', 'picture'], code: ['message', 'clue', 'given'], logic: ['question', 'groups', 'clues'] };
const PUZZLE_SHOWN = { wordsearch: ['grid', 'words', 'secretClue'], tiles: ['words'], jigsaw: ['cols', 'rows', 'across', 'down', 'order'], code: ['words', 'given', 'used', 'clue'], logic: ['question', 'groups', 'clues'] };

export function validatePuzzle(input) {
  check(isObject(input) && Object.hasOwn(PUZZLE_KEYS, input.type), `puzzle type must be one of: ${Object.keys(PUZZLE_KEYS).join(', ')}`);
  onlyKeys(input, ['type', 'title', 'intro', ...PUZZLE_KEYS[input.type]], 'puzzle');
  const word = (w, min, max) => {
    check(typeof w === 'string' && new RegExp(`^[A-Z]{${min},${max}}$`).test(w), `puzzle words must be ${min} to ${max} capital letters: ${w}`);
    return w;
  };
  const words = (min, max, each) => {
    check(Array.isArray(input.words) && input.words.length >= min && input.words.length <= max, `this puzzle needs ${min} to ${max} words`);
    return input.words.map(each);
  };
  const out = { type: input.type, title: text(input.title, 'puzzle title', 80), intro: text(input.intro, 'puzzle intro', 500) };
  if (input.type === 'wordsearch') {
    const size = input.size ?? 11;
    check(isInt(size, 8, 15), 'word search size must be 8 to 15');
    out.size = size;
    out.hard = input.hard === true;
    out.words = words(3, 14, (w) => word(w, 3, size));
    if (input.secret !== undefined) {
      onlyKeys(input.secret, ['word', 'clue'], 'puzzle secret');
      out.secret = { word: word(input.secret.word, 3, size), clue: text(input.secret.clue, 'secret clue', 200) };
    }
    const all = [...out.words, ...(out.secret ? [out.secret.word] : [])];
    const back = (w) => [...w].reverse().join('');
    check(all.every((a, i) => all.every((b, j) => i === j || (!b.includes(a) && !b.includes(back(a))))), 'no word may hide inside another');
  } else if (input.type === 'tiles') {
    out.words = words(1, 6, (w) => {
      onlyKeys(w, ['word', 'clue'], 'puzzle word');
      check(new Set(word(w.word, 3, 10)).size > 1, 'a word needs at least two different letters');
      return { word: w.word, clue: text(w.clue, 'word clue', 200) };
    });
  } else if (input.type === 'code') {
    check(typeof input.message === 'string' && /^[A-Z]+( [A-Z]+){2,11}$/.test(input.message) && input.message.length <= 70, 'a code message needs 3 to 12 words in capital letters, 70 characters at most');
    check(input.message.split(' ').every((w) => w.length <= 10), 'code words can have 10 letters at most');
    out.message = input.message;
    out.clue = text(input.clue, 'code clue', 200);
    out.given = input.given ?? 4;
    check(isInt(out.given, 1, 10), 'given must be 1 to 10 letters');
  } else if (input.type === 'logic') {
    out.question = text(input.question, 'logic question', 200);
    check(Array.isArray(input.groups) && input.groups.length >= 2 && input.groups.length <= 4, 'a logic mystery needs 2 to 4 groups');
    const size = input.groups[0]?.items?.length;
    check(isInt(size, 3, 5), 'each group needs 3 to 5 things');
    out.groups = input.groups.map((g) => {
      onlyKeys(g, ['name', 'items'], 'logic group');
      check(Array.isArray(g.items) && g.items.length === size, 'every group needs the same number of things');
      return { name: text(g.name, 'group name', 30), items: g.items.map((i) => text(i, 'thing', 24)) };
    });
    const things = out.groups.flatMap((g) => g.items);
    check(new Set(things).size === things.length, 'every thing needs a different name');
    check(Array.isArray(input.clues) && input.clues.length >= 2 && input.clues.length <= 12, 'a logic mystery needs 2 to 12 clues');
    out.clues = input.clues.map((c) => {
      onlyKeys(c, ['text', 'rule'], 'logic clue');
      const [kind, ...names] = Array.isArray(c.rule) ? c.rule : [];
      check({ is: 2, not: 2, either: 3 }[kind] === names.length && names.every((x) => things.includes(x)), `a clue rule looks like ["is", "A", "B"], ["not", "A", "B"] or ["either", "A", "B", "C"]: ${JSON.stringify(c.rule)}`);
      return { text: text(c.text, 'clue', 200), rule: c.rule };
    });
    const answers = checkLogic(out);
    check(answers.length === 1, answers.length ? 'these clues leave more than one answer' : 'these clues contradict each other');
  } else {
    check(isInt(input.cols, 2, 5) && isInt(input.rows, 2, 5), 'a jigsaw is 2 to 5 pieces each way');
    out.cols = input.cols;
    out.rows = input.rows;
    out.picture = validateMap(input.picture);
    check(out.picture.width * input.rows === out.picture.height * input.cols, 'the picture must be the same shape as the jigsaw, such as 16 by 12 squares for 4 by 3 pieces');
  }
  return out;
}

export function validateScene(scene, heroes) {
  onlyKeys(scene, ['title', 'blocks', 'ideas', 'heroUpdates', 'deliverFood', 'stinkShield'], 'scene');
  const deliverFood = scene.deliverFood ?? [];
  check(Array.isArray(deliverFood) && new Set(deliverFood).size === deliverFood.length, 'deliverFood must be a list of different hero ids');
  for (const id of deliverFood) check(heroes.some((h) => h.id === id), `deliverFood for unknown hero: ${id}`);
  check(scene.stinkShield === undefined || isInt(scene.stinkShield, 0, 999), 'stinkShield must be 0 to 999');
  check(Array.isArray(scene.blocks) && scene.blocks.length >= 1 && scene.blocks.length <= 40, 'scene needs 1 to 40 blocks');
  check(Array.isArray(scene.ideas) && scene.ideas.length >= 2 && scene.ideas.length <= 4, 'scene needs 2 to 4 ideas');
  const updates = scene.heroUpdates ?? [];
  check(Array.isArray(updates), 'heroUpdates must be a list');
  const seen = new Set();
  return {
    title: text(scene.title, 'scene title', 100),
    blocks: scene.blocks.map((b) => {
      onlyKeys(b, ['speaker', 'text'], 'block');
      return { speaker: text(b.speaker, 'speaker', 60), text: text(b.text, 'block text') };
    }),
    ideas: scene.ideas.map((i) => text(i, 'idea', 200)),
    heroUpdates: updates.map((u) => {
      onlyKeys(u, ['id', 'hearts', 'lives', 'sleepy', 'addItems', 'removeItems'], 'heroUpdate');
      const hero = heroes.find((h) => h.id === u.id);
      check(hero, `heroUpdate for unknown hero: ${u.id}`);
      check(!seen.has(u.id), `two heroUpdates for ${u.id}`);
      seen.add(u.id);
      const hearts = u.hearts ?? 0;
      check(isInt(hearts, -200, 200), 'heroUpdate hearts is a change such as -2 or 3');
      const { lives = 0, sleepy = 0 } = u;
      check(isInt(lives, -LIVES, LIVES) && isInt(sleepy, -YAWNING, YAWNING), 'heroUpdate lives and sleepy are changes such as 1 or -3');
      check(isCat(hero) || (!lives && !sleepy), `${hero.id} is not a cat, so has no lives or sleepiness to change`);
      const addItems = itemList(u.addItems ?? [], 'addItems');
      const removeItems = itemList(u.removeItems ?? [], 'removeItems');
      const bag = [...hero.items];
      for (const item of removeItems) {
        const at = bag.indexOf(item);
        check(at !== -1, `${hero.id} does not have "${item}"`);
        bag.splice(at, 1);
      }
      check(bag.length + addItems.length <= 50, `${hero.id} is carrying too much`);
      return { id: u.id, hearts, ...(lives && { lives }), ...(sleepy && { sleepy }), addItems, removeItems };
    }),
    deliverFood,
    ...(scene.stinkShield !== undefined && { stinkShield: scene.stinkShield }),
  };
}

function applyUpdate(hero, update) {
  const items = [...hero.items];
  for (const item of update.removeItems) items.splice(items.indexOf(item), 1);
  const hearts = Math.max(0, Math.min(hero.maxHearts, hero.hearts + update.hearts));
  const within = (v, min, max) => Math.max(min, Math.min(max, v));
  return {
    ...hero,
    hearts,
    items: [...items, ...update.addItems],
    ...(isCat(hero) && { lives: within(hero.lives + (update.lives ?? 0), 1, LIVES), sleepy: within(hero.sleepy + (update.sleepy ?? 0), 0, YAWNING) }),
  };
}

function validateTurn(body, heroes) {
  onlyKeys(body, ['campaign', 'scene', 'submissionId', 'heroes', 'note'], 'turn');
  check(typeof body.submissionId === 'string' && /^[\w-]{8,64}$/.test(body.submissionId), 'submissionId is required');
  check(Array.isArray(body.heroes) && body.heroes.length === heroes.length, 'every hero must be in the turn');
  const turnHeroes = heroes.map((hero) => {
    const entry = body.heroes.find((h) => h?.id === hero.id);
    check(entry, `missing hero: ${hero.name}`);
    onlyKeys(entry, ['id', 'did', 'rolls', 'hearts', 'items', 'nap'], hero.name);
    check(entry.nap === undefined || typeof entry.nap === 'boolean', `${hero.name}: nap must be true or false`);
    check(!entry.nap || isCat(hero), `${hero.name} is not a cat`);
    check(typeof entry.did === 'string' && entry.did.length <= 2000, `${hero.name}: that is too long (max 2000 characters)`);
    check(Array.isArray(entry.rolls) && entry.rolls.length <= 20, `${hero.name}: too many rolls`);
    check(isInt(entry.hearts, 0, hero.maxHearts), `${hero.name}: hearts must be 0 to ${hero.maxHearts}`);
    return {
      id: hero.id,
      did: entry.did.trim(),
      rolls: entry.rolls.map((r) => {
        onlyKeys(r, ['die', 'result'], 'roll');
        check(DICE.includes(r.die), `${hero.name}: unknown dice`);
        check(isInt(r.result, 1, r.die), `${hero.name}: a d${r.die} can only show 1 to ${r.die}`);
        return { die: r.die, result: r.result };
      }),
      hearts: entry.hearts,
      items: itemList(entry.items, `${hero.name} items`),
      ...(entry.nap && { nap: true }),
    };
  });
  const note = body.note ?? '';
  check(typeof note === 'string' && note.length <= 2000, 'the note is too long');
  check(turnHeroes.some((h) => h.did || h.nap) || note.trim(), 'Write what at least one hero did first');
  return { submissionId: body.submissionId, heroes: turnHeroes, note: note.trim() };
}

export class Store {
  #decoded = null;
  #masked = null;

  // hairballs: 0 to 1 replaces the usual chance, so a test can have one every time or never.
  constructor(root, { hairballs } = {}) {
    this.root = path.resolve(root);
    this.hairballs = hairballs;
  }

  #read(file) {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  }

  #temp(file, data) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.${randomUUID()}.tmp`;
    fs.writeFileSync(tmp, Buffer.isBuffer(data) ? data : JSON.stringify(data, null, 2) + '\n');
    return tmp;
  }

  // Readers never see a half-written file.
  #replace(file, data) {
    fs.renameSync(this.#temp(file, data), file);
  }

  // As above, and fails if the file is already there, even when two requests race.
  #createOnce(file, data) {
    const tmp = this.#temp(file, data);
    try {
      fs.linkSync(tmp, file);
      return true;
    } catch (e) {
      if (e.code === 'EEXIST') return false;
      throw e;
    } finally {
      fs.unlinkSync(tmp);
    }
  }

  dir(slug) {
    check(slugOk(slug), 'campaign name must be lowercase letters, numbers and dashes');
    return path.join(this.root, slug);
  }

  #numbered(slug, kind, n) {
    return path.join(this.dir(slug), kind, `${String(n).padStart(3, '0')}.json`);
  }

  active() {
    const file = path.join(this.root, 'active.json');
    return fs.existsSync(file) ? this.#read(file).campaign : null;
  }

  list() {
    if (!fs.existsSync(this.root)) return [];
    return fs.readdirSync(this.root).filter((d) => fs.existsSync(path.join(this.root, d, 'campaign.json'))).sort();
  }

  use(slug) {
    check(fs.existsSync(path.join(this.dir(slug), 'campaign.json')), `no campaign called ${slug}`);
    this.#replace(path.join(this.root, 'active.json'), { campaign: slug });
  }

  create(slug, input) {
    onlyKeys(input, ['title', 'overview', 'heroes', 'scene', 'food'], 'campaign');
    const food = input.food && validateFood(input.food);
    const dir = this.dir(slug);
    check(!fs.existsSync(path.join(dir, 'campaign.json')), `campaign ${slug} already exists`);
    const title = text(input.title, 'campaign title', 100);
    const overview = text(input.overview, 'campaign overview');
    check(Array.isArray(input.heroes) && input.heroes.length >= 1 && input.heroes.length <= 6, 'a campaign needs 1 to 6 heroes');
    const heroes = input.heroes.map(validateHero);
    check(new Set(heroes.map((h) => h.id)).size === heroes.length, 'hero ids must be different');
    const scene = validateScene(input.scene, heroes);
    check(scene.heroUpdates.length + scene.deliverFood.length === 0 && scene.stinkShield === undefined, 'the opening scene cannot change heroes or food');
    fs.mkdirSync(path.join(dir, 'dm'), { recursive: true });
    this.#replace(path.join(dir, 'heroes.json'), heroes);
    this.#replace(this.#numbered(slug, 'scenes', 1), scene);
    this.#replace(path.join(dir, 'campaign.json'), { title, overview, ...(food && { food }) });
    this.use(slug);
  }

  #sceneCount(slug) {
    return fs.readdirSync(path.join(this.dir(slug), 'scenes')).filter((f) => /^\d+\.json$/.test(f)).length;
  }

  #turn(slug, n) {
    const file = this.#numbered(slug, 'turns', n);
    return fs.existsSync(file) ? this.#read(file) : null;
  }

  // Everything the players may see, field by field. Nothing from dm/ goes in, except that hidden
  // maps say how much has been explored.
  state() {
    const slug = this.active();
    if (!slug) return { campaign: null };
    const { title, overview, food } = this.#read(path.join(this.dir(slug), 'campaign.json'));
    const heroes = this.#read(path.join(this.dir(slug), 'heroes.json')).map(validateHero);
    const hairballs = this.#hairballs(slug);
    const scenes = [];
    for (let n = 1; n <= this.#sceneCount(slug); n++) {
      const { title, blocks, ideas, heroUpdates, delivered = 0, lostLives = [] } = this.#read(this.#numbered(slug, 'scenes', n));
      const turn = this.#turn(slug, n);
      scenes.push({
        number: n,
        title,
        blocks: blocks.map(({ speaker, text }) => ({ speaker, text })),
        ideas,
        heroUpdates,
        delivered,
        lostLives,
        hairball: hairballs[n]?.hero ?? null,
        turn: turn && {
          note: turn.note,
          lostLives: turn.lostLives ?? [],
          heroes: turn.heroes.map(({ id, did, rolls, nap = false }) => ({ id, did, rolls, nap })),
        },
      });
    }
    return {
      campaign: { slug, title, overview },
      heroes,
      scenes,
      food: food ? validateFood(food) : null,
      maps: this.#published(slug, 'maps').map(({ id, title, version, hidden }) => {
        if (!hidden) return { id, title, version: String(version), explored: true };
        const board = this.#board(slug, this.#readTable(slug), id);
        return { id, title, version: `${version}.${board.changes}`, explored: board.explored.some((r) => r.includes('1')) };
      }),
      puzzles: this.#published(slug, 'puzzles').map((p) => ({
        id: p.id, type: p.type, title: p.title, intro: p.intro, version: p.version,
        ...Object.fromEntries(PUZZLE_SHOWN[p.type].map((k) => [k, p[k]])),
      })),
    };
  }

  // Maps or puzzles the players can see, oldest first.
  #published(slug, kind) {
    const dir = path.join(this.dir(slug), kind);
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir).filter((f) => f.endsWith('.json'))
      .map((f) => ({ id: f.slice(0, -5), ...this.#read(path.join(dir, f)) }))
      .sort((a, b) => a.addedAt.localeCompare(b.addedAt) || a.id.localeCompare(b.id));
  }

  // The shown half goes where the server looks, the secret half to dm/. The data file is
  // written last, so the page never lists something whose picture is not ready.
  publish(kind, id, { shown, secret, png }, { force = false } = {}) {
    check(['maps', 'puzzles'].includes(kind) && slugOk(id), 'names must be lowercase letters, numbers and dashes');
    const slug = this.active();
    check(slug, 'there is no active campaign');
    const file = path.join(this.dir(slug), kind, `${id}.json`);
    const old = fs.existsSync(file) ? this.#read(file) : null;
    check(!old || force, `${id} already exists (use --force to replace it)`);
    this.#replace(path.join(this.dir(slug), 'dm', kind, `${id}.json`), secret);
    if (png) this.#replace(path.join(this.dir(slug), kind, `${id}.png`), png);
    this.#replace(file, { ...shown, version: (old?.version ?? 0) + 1, addedAt: old?.addedAt ?? new Date().toISOString() });
  }

  picture(kind, id) {
    const slug = this.active();
    if (!slug || !['maps', 'puzzles'].includes(kind) || !slugOk(id)) return null;
    const file = path.join(this.dir(slug), kind, `${id}.png`);
    if (!fs.existsSync(file)) return null;
    const map = kind === 'maps' && this.#published(slug, 'maps').find((m) => m.id === id);
    if (!map?.hidden) return fs.readFileSync(file);
    const { explored, changes } = this.#board(slug, this.#readTable(slug), id);
    const whole = `${slug}/${id}/${map.version}`;
    const key = `${whole}/${changes}`;
    if (this.#masked?.key !== key) {
      if (this.#decoded?.key !== whole) this.#decoded = { key: whole, image: decode(fs.readFileSync(file)) };
      this.#masked = { key, png: encodeShown(this.#decoded.image, explored) };
    }
    return this.#masked.png;
  }

  // The table: which map is out, where everyone is, and what has been explored.
  // It sits in dm/ because it also knows where unseen creatures are.
  #tableFile(slug) {
    return path.join(this.dir(slug), 'dm', 'table.json');
  }

  #readTable(slug) {
    const file = this.#tableFile(slug);
    return fs.existsSync(file) ? this.#read(file) : { map: null, boards: {} };
  }

  #rows(slug, id) {
    return this.#read(path.join(this.dir(slug), 'dm', 'maps', `${id}.json`)).rows;
  }

  #board(slug, table, id) {
    const rows = this.#rows(slug, id);
    const board = Object.hasOwn(table.boards, id) ? table.boards[id] : null;
    if (board && board.explored.length === rows.length && board.explored[0].length === rows[0].length) return board;
    table.boards[id] = { heroes: {}, creatures: [], explored: rows.map((r) => '0'.repeat(r.length)), changes: (board?.changes ?? 0) + 1 };
    return table.boards[id];
  }

  // The web server and the DM command can both change the heroes and the table, so they take turns.
  #locked(change) {
    const slug = this.active();
    if (!slug) throw new StoreError('There is no campaign yet', 'conflict');
    const lock = `${this.#tableFile(slug)}.lock`;
    fs.mkdirSync(path.dirname(lock), { recursive: true });
    for (let tries = 0; ; tries++) {
      try {
        fs.closeSync(fs.openSync(lock, 'wx'));
        break;
      } catch (e) {
        if (e.code !== 'EEXIST') throw e;
        // Nothing holds this for more than a moment, so an old one was left by a crash.
        const age = Date.now() - (fs.statSync(lock, { throwIfNoEntry: false })?.mtimeMs ?? Date.now());
        if (age > 5000) fs.rmSync(lock, { force: true });
        if (tries > 400) throw new StoreError('The table is busy. Try again.', 'conflict');
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
      }
    }
    try {
      return change(slug);
    } finally {
      fs.rmSync(lock, { force: true });
    }
  }

  #changeTable(change) {
    return this.#locked((slug) => {
      const table = this.#readTable(slug);
      const result = change(table, slug);
      this.#replace(this.#tableFile(slug), table);
      return result;
    });
  }

  // A cat that loses a life wakes up where the heroes first came onto the map.
  #wakeSomewhereSafe(slug, lost) {
    const table = this.#readTable(slug);
    const map = table.map && this.#published(slug, 'maps').find((m) => m.id === table.map);
    if (!map || !lost.length) return;
    const board = this.#board(slug, table, map.id);
    if (!board.start) return;
    for (const { id } of lost) if (board.heroes[id]) board.heroes[id] = { ...board.start };
    this.#uncover(board, this.#seenNow(this.#rows(slug, map.id), board, map.hidden));
    this.#replace(this.#tableFile(slug), table);
  }

  #saveHeroes(slug, heroes) {
    this.#replace(path.join(this.dir(slug), 'heroes.json'), heroes);
  }

  // By scene number. In dm/ because the players are not told which ones are strange.
  #hairballs(slug) {
    const file = path.join(this.dir(slug), 'dm', 'hairballs.json');
    return fs.existsSync(file) ? this.#read(file) : {};
  }

  #hairball(slug, heroes, chance) {
    const all = this.#hairballs(slug);
    const scene = this.#sceneCount(slug);
    if (all[scene]) return;
    const made = rollHairball(heroes, chance);
    if (!made) return;
    const table = this.#readTable(slug);
    const at = Object.hasOwn(table.boards, table.map ?? '') ? table.boards[table.map].heroes[made.hero] : null;
    all[scene] = { ...made, ...(at && { map: table.map, x: at.x, y: at.y }) };
    this.#replace(path.join(this.dir(slug), 'dm', 'hairballs.json'), all);
  }

  // For the DM, when the moment is too good to leave to chance.
  makeHairball(id) {
    return this.#locked((slug) => {
      const hero = this.state().heroes.find((h) => h.id === id);
      check(hero && isCat(hero) && hero.hearts > 0, 'hairballs need a cat who is not knocked out');
      check(!this.#hairballs(slug)[this.#sceneCount(slug)], 'this scene already has a hairball');
      this.#hairball(slug, [hero], 1);
      return this.#hairballs(slug)[this.#sceneCount(slug)];
    });
  }

  // Turns every hero into a cat with nine lives. hearts: the new most hearts for each, by id.
  startCatRules(hearts) {
    return this.#locked((slug) => {
      const { heroes } = this.state();
      check(heroes.every((h) => !isCat(h)), 'the heroes already have lives');
      onlyKeys(hearts, heroes.map((h) => h.id), 'hearts');
      this.#saveHeroes(slug, heroes.map((h) => validateHero({ ...h, maxHearts: hearts[h.id], hearts: hearts[h.id], lives: LIVES })));
    });
  }

  #mapOrFail(slug, id) {
    const map = this.#published(slug, 'maps').find((m) => m.id === id);
    check(map, `no map called ${id}`);
    return map;
  }

  #seenNow(rows, board, hidden) {
    const seen = new Set();
    for (const at of Object.values(board.heroes)) for (const s of sight(rows, at, hidden ? SIGHT : Infinity)) seen.add(s);
    return seen;
  }

  #uncover(board, seen) {
    const before = board.explored.join();
    board.explored = board.explored.map((row, y) => [...row].map((c, x) => (seen.has(`${x},${y}`) ? '1' : c)).join(''));
    if (board.explored.join() !== before) board.changes++;
  }

  // What the table screen shows. Unseen creatures are left out completely.
  table() {
    const slug = this.active();
    const none = { campaign: slug, map: null };
    if (!slug) return none;
    const table = this.#readTable(slug);
    const map = table.map && this.#published(slug, 'maps').find((m) => m.id === table.map);
    if (!map) return none;
    const rows = this.#rows(slug, map.id);
    const board = this.#board(slug, table, map.id);
    const seen = this.#seenNow(rows, board, map.hidden);
    const scene = this.#sceneCount(slug);
    const hairball = this.#hairballs(slug)[scene];
    return {
      campaign: slug,
      map: { id: map.id, title: map.title, cols: rows[0].length, rows: rows.length, version: map.hidden ? `${map.version}.${board.changes}` : String(map.version) },
      heroes: this.state().heroes.filter((h) => board.heroes[h.id]).map(({ id, name, colour }) => {
        const { x, y, path: walked } = board.heroes[id];
        return { id, name, colour, x, y, path: walked };
      }),
      creatures: board.creatures.filter((c) => seen.has(`${c.x},${c.y}`)).map(({ id, type, name, x, y }) => ({ id, type, name, x, y })),
      // Boxes stay put, so once found they are always shown.
      boxes: (board.boxes ?? []).filter((b) => !map.hidden || board.explored[b.y][b.x] === '1'),
      hairball: hairball ? { scene, hero: hairball.hero, ...(hairball.map === map.id && { x: hairball.x, y: hairball.y }) } : null,
    };
  }

  // player: walk over explored ground only, and stop when something new comes into view.
  // jump: for the DM, when the story lets a hero swim, climb or fly.
  moveHero(input, { player = false, jump = false } = {}) {
    onlyKeys(input, ['map', 'hero', 'x', 'y'], 'move');
    const hero = this.state().heroes?.find((h) => h.id === input.hero);
    let coughed = false;
    const result = this.#changeTable((table, slug) => {
      if (!table.map || (player && input.map !== table.map)) throw new StoreError('The map has changed', 'conflict');
      const { hidden } = this.#mapOrFail(slug, table.map);
      const rows = this.#rows(slug, table.map);
      const board = this.#board(slug, table, table.map);
      const from = hero && board.heroes[hero.id];
      check(from, 'That hero is not on this map');
      check(isInt(input.x, 0, rows[0].length - 1) && isInt(input.y, 0, rows.length - 1), 'That is off the map');
      check(!player || hero.hearts > 0, `${hero.name} is knocked out. A friend can help!`);
      const known = (x, y) => !hidden || board.explored[y][x] === '1';
      check(!player || known(input.x, input.y), 'Nobody has explored there yet');
      const walk = jump ? [[from.x, from.y], [input.x, input.y]]
        : findPath(rows, [from.x, from.y], [input.x, input.y], player ? ([x, y]) => known(x, y) : undefined);
      check(walk, `${hero.name} cannot walk there`);
      const inView = (seen) => board.creatures.filter((c) => seen.has(`${c.x},${c.y}`));
      const met = new Set(inView(this.#seenNow(rows, board, hidden)).map((c) => c.id));
      let stopped = null;
      const walked = [walk[0]];
      for (const [x, y] of walk.slice(1)) {
        board.heroes[hero.id] = { x, y };
        walked.push([x, y]);
        const seen = this.#seenNow(rows, board, hidden);
        this.#uncover(board, seen);
        const fresh = inView(seen).find((c) => !met.has(c.id));
        if (fresh && player) { stopped = fresh.name; break; }
      }
      board.heroes[hero.id] = { ...board.heroes[hero.id], path: walked };
      const { x, y } = board.heroes[hero.id];
      const box = walked.length > 1 && isCat(hero) && hero.hearts > 0 && board.boxes?.find((b) => b.x === x && b.y === y && !b.squashed);
      if (box) {
        box.squashed = true;
        this.#saveHeroes(slug, this.state().heroes.map((h) => (h.id === hero.id ? { ...h, hearts: h.maxHearts, boxesSat: h.boxesSat + 1 } : h)));
      }
      coughed = player && walked.length > 1;
      return { x, y, square: squareName({ x, y }), stopped, satInBox: Boolean(box) };
    });
    if (coughed) this.#locked((slug) => this.#hairball(slug, [hero], this.hairballs ?? 1 / 25));
    return result;
  }

  #square(rows, name) {
    const at = parseSquare(name);
    check(at && rows[at.y]?.[at.x], `no such square: ${name}`);
    return at;
  }

  // Puts a map on the table. Heroes stay where they were last time, or gather around a square.
  showMap(id, square) {
    const heroes = this.state().heroes ?? [];
    return this.#changeTable((table, slug) => {
      const { hidden } = this.#mapOrFail(slug, id);
      const rows = this.#rows(slug, id);
      const board = this.#board(slug, table, id);
      const missing = heroes.filter((h) => square || !board.heroes[h.id]);
      if (missing.length) {
        check(square, 'say where the heroes start, such as: table show forest F7');
        board.start = this.#square(rows, square);
        const queue = [board.start];
        check(canWalk(rows[queue[0].y][queue[0].x]), `${square} is not open ground`);
        const tried = new Set([squareName(queue[0])]);
        const free = [];
        while (queue.length && free.length < missing.length) {
          const at = queue.shift();
          free.push(at);
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const next = { x: at.x + dx, y: at.y + dy };
            if (canWalk(rows[next.y]?.[next.x]) && !tried.has(squareName(next))) { tried.add(squareName(next)); queue.push(next); }
          }
        }
        missing.forEach((h, i) => { board.heroes[h.id] = free[i % free.length]; });
      }
      table.map = id;
      this.#uncover(board, this.#seenNow(rows, board, hidden));
    });
  }

  // map: defaults to the one on the table, so surprises can be set up in advance.
  placeCreature(id, square, type, name, map) {
    check(slugOk(id), 'creature ids must be lowercase letters, numbers and dashes');
    return this.#changeTable((table, slug) => {
      const on = map ?? table.map;
      this.#mapOrFail(slug, on);
      const at = this.#square(this.#rows(slug, on), square);
      const board = this.#board(slug, table, on);
      const old = board.creatures.find((c) => c.id === id);
      check(CREATURES.includes(type ?? old?.type), `creature type must be one of: ${CREATURES.join(', ')}`);
      const creature = { id, type: type ?? old.type, name: text(name ?? old?.name, 'creature name', 40), ...at };
      board.creatures = [...board.creatures.filter((c) => c.id !== id), creature];
    });
  }

  // A cardboard box on the ground, or takes one away.
  placeBox(square, map, { remove = false } = {}) {
    return this.#changeTable((table, slug) => {
      const on = map ?? table.map;
      this.#mapOrFail(slug, on);
      const rows = this.#rows(slug, on);
      const at = this.#square(rows, square);
      check(canWalk(rows[at.y][at.x]), `${square} is not open ground`);
      const board = this.#board(slug, table, on);
      const others = (board.boxes ?? []).filter((b) => b.x !== at.x || b.y !== at.y);
      check(!remove || others.length < (board.boxes ?? []).length, `no box at ${square}`);
      board.boxes = remove ? others : [...others, { ...at, squashed: false }];
    });
  }

  removeCreature(id, map) {
    return this.#changeTable((table, slug) => {
      const on = map ?? table.map;
      this.#mapOrFail(slug, on);
      const board = this.#board(slug, table, on);
      check(board.creatures.some((c) => c.id === id), `no creature called ${id}`);
      board.creatures = board.creatures.filter((c) => c.id !== id);
    });
  }

  // Uncovers the whole map, or the squares around one.
  reveal(square, reach = 2) {
    return this.#changeTable((table, slug) => {
      check(table.map, 'there is no map on the table');
      const rows = this.#rows(slug, table.map);
      const at = square === 'all' ? null : this.#square(rows, square);
      const shown = new Set();
      rows.forEach((row, y) => [...row].forEach((_, x) => {
        if (!at || Math.max(Math.abs(x - at.x), Math.abs(y - at.y)) <= reach) shown.add(`${x},${y}`);
      }));
      this.#uncover(this.#board(slug, table, table.map), shown);
    });
  }

  // For the DM: everything, seen or not, with squares by name.
  tableStatus() {
    const slug = this.active();
    check(slug, 'there is no active campaign');
    const table = this.#readTable(slug);
    if (!table.map) return { map: null, maps: this.state().maps.map((m) => m.id) };
    const { rows, objects = [], labels = [], secrets = [] } = this.#read(path.join(this.dir(slug), 'dm', 'maps', `${table.map}.json`));
    const board = this.#board(slug, table, table.map);
    const spot = ({ x, y }) => squareName({ x: Math.min(Math.floor(x), rows[0].length - 1), y: Math.min(Math.floor(y), rows.length - 1) });
    const visible = new Set(this.table().creatures.map((c) => c.id));
    return {
      map: table.map,
      heroes: Object.fromEntries(Object.entries(board.heroes).map(([id, at]) => [id, squareName(at)])),
      creatures: board.creatures.map((c) => ({ id: c.id, type: c.type, name: c.name, square: squareName(c), seen: visible.has(c.id) })),
      boxes: (board.boxes ?? []).map((b) => `${squareName(b)}${b.squashed ? ' (squashed)' : ''}`),
      places: [...labels.map((l) => `${l.text}: ${spot(l)}`), ...objects.map((o) => `${o.type}: ${spot(o)}`)],
      secrets: secrets.map((x) => `${spot(x)}: ${x.text}`),
      rows: rows.map((row, y) => `${String(y + 1).padStart(2)} ${row}`),
      explored: board.explored,
    };
  }

  setFood(input) {
    const slug = this.active();
    check(slug, 'there is no active campaign');
    const file = path.join(this.dir(slug), 'campaign.json');
    this.#replace(file, { ...this.#read(file), food: validateFood(input) });
  }

  submitTurn(body) {
    return this.#locked(() => this.#submitTurn(body));
  }

  #submitTurn(body) {
    const state = this.state();
    if (!state.campaign) throw new StoreError('There is no campaign yet', 'conflict');
    const n = state.scenes.length;
    if (body?.campaign !== state.campaign.slug || body?.scene !== n) {
      const earlier = body?.campaign === state.campaign.slug && Number.isInteger(body?.scene) && body.scene > 0 ? this.#turn(state.campaign.slug, body.scene) : null;
      if (earlier && earlier.submissionId === body.submissionId) return { scene: body.scene, repeated: true };
      throw new StoreError('The story has moved on. Have a look at the new scene.', 'conflict');
    }
    const turn = validateTurn(body, state.heroes);
    const slug = state.campaign.slug;
    const before = state.heroes.map(({ id, hearts, items, lives, sleepy }) => ({ id, hearts, items, lives, sleepy }));
    const after = state.heroes.map((h) => {
      const { hearts, items, nap } = turn.heroes.find((t) => t.id === h.id);
      const { hero, lost } = loseLife({ ...h, hearts, items });
      return { hero: nap ? takeNap(hero) : hero, lost };
    });
    const heroes = after.map((a) => a.hero);
    const lostLives = after.map((a) => a.lost).filter(Boolean);
    const record = { ...turn, lostLives, before, submittedAt: new Date().toISOString() };
    if (!this.#createOnce(this.#numbered(slug, 'turns', n), record)) {
      if (this.#turn(slug, n).submissionId === turn.submissionId) return { scene: n, repeated: true };
      throw new StoreError('This turn was already sent', 'conflict');
    }
    this.#saveHeroes(slug, heroes);
    this.#wakeSomewhereSafe(slug, lostLives);
    this.#hairball(slug, heroes, this.hairballs ?? 1 / 4);
    return { scene: n, repeated: false };
  }

  publishScene(input, options) {
    return this.#locked(() => this.#publishScene(input, options));
  }

  #publishScene(input, { force = false } = {}) {
    const state = this.state();
    check(state.campaign, 'there is no active campaign');
    const slug = state.campaign.slug;
    const n = state.scenes.length;
    check(force || this.#turn(slug, n), `scene ${n} has no submitted turn yet (use --force to continue anyway)`);
    const scene = validateScene(input, state.heroes);
    check(state.food || (scene.deliverFood.length === 0 && scene.stinkShield === undefined), 'this campaign has no food goal');
    let delivered = 0;
    const lostLives = [];
    const napped = this.#turn(slug, n)?.heroes.filter((h) => h.nap).map((h) => h.id) ?? [];
    const heroes = state.heroes.map((h) => {
      const update = scene.heroUpdates.find((u) => u.id === h.id);
      const rested = tire(h, napped.includes(h.id));
      let hero = update ? applyUpdate(rested, update) : rested;
      if (scene.deliverFood.includes(h.id)) {
        const items = hero.items.filter((i) => !isFood(i));
        delivered += hero.items.length - items.length;
        hero = { ...hero, items };
      }
      const after = loseLife(hero);
      if (after.lost) lostLives.push(after.lost);
      return after.hero;
    });
    if (!this.#createOnce(this.#numbered(slug, 'scenes', n + 1), { ...scene, delivered, lostLives })) throw new StoreError(`scene ${n + 1} already exists`, 'conflict');
    this.#saveHeroes(slug, heroes);
    this.#wakeSomewhereSafe(slug, lostLives);
    if (state.food) {
      this.setFood({ ...state.food, delivered: state.food.delivered + delivered, stinkShield: scene.stinkShield ?? state.food.stinkShield });
    }
    return n + 1;
  }

  // For the DM: what the heroes look like now and what was just submitted.
  status() {
    const state = this.state();
    if (!state.campaign) return { campaign: null, campaigns: this.list() };
    const n = state.scenes.length;
    const turn = this.#turn(state.campaign.slug, n);
    return {
      campaign: state.campaign,
      dmNotes: path.join(this.dir(state.campaign.slug), 'dm'),
      heroes: state.heroes,
      food: state.food,
      maps: state.maps.map((m) => m.id),
      puzzles: state.puzzles.map((p) => p.id),
      scene: state.scenes[n - 1],
      waitingFor: turn ? 'the DM to write the next scene' : 'the players to submit their turn',
      turn,
      hairball: this.#hairballs(state.campaign.slug)[n] ?? null,
    };
  }
}
