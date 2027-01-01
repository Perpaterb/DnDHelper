// Campaign files on disk. Both the web server and the DM command line go through here,
// so there is one set of rules for what counts as a valid hero, scene or turn.
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { OBJECTS, SQUARE, TERRAIN } from './map.js';

export const ABILITIES = ['strength', 'dexterity', 'constitution', 'intelligence', 'wisdom', 'charisma'];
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
  onlyKeys(hero, ['id', 'name', 'kind', 'role', 'about', 'colour', 'abilities', 'hearts', 'maxHearts', 'armour', 'moves', 'items'], 'hero');
  check(slugOk(hero.id), 'hero id must be lowercase letters, numbers and dashes');
  check(/^#[0-9a-f]{6}$/i.test(hero.colour), `${hero.id}: colour must look like #aa3366`);
  onlyKeys(hero.abilities, ABILITIES, `${hero.id} abilities`);
  for (const a of ABILITIES) check(isInt(hero.abilities[a], -5, 10), `${hero.id}: ${a} must be a bonus from -5 to 10`);
  check(isInt(hero.maxHearts, 1, 200), `${hero.id}: maxHearts must be 1 to 200`);
  check(isInt(hero.hearts, 0, hero.maxHearts), `${hero.id}: hearts must be 0 to ${hero.maxHearts}`);
  check(isInt(hero.armour, 1, 30), `${hero.id}: armour must be 1 to 30`);
  check(Array.isArray(hero.moves) && hero.moves.length >= 2 && hero.moves.length <= 4, `${hero.id}: needs 2 to 4 moves`);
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
  };
}

const isFood = (item) => /^food:/i.test(item);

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
  onlyKeys(input, ['title', 'rows', 'objects', 'labels', 'secrets'], 'map');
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

const PUZZLE_KEYS = { wordsearch: ['words', 'secret', 'size', 'hard'], tiles: ['words'], jigsaw: ['cols', 'rows', 'picture'] };
const PUZZLE_SHOWN = { wordsearch: ['grid', 'words', 'secretClue'], tiles: ['words'], jigsaw: ['cols', 'rows', 'across', 'down', 'order'] };

export function validatePuzzle(input) {
  check(isObject(input) && Object.hasOwn(PUZZLE_KEYS, input.type), 'puzzle type must be wordsearch, tiles or jigsaw');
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
      onlyKeys(u, ['id', 'hearts', 'addItems', 'removeItems'], 'heroUpdate');
      const hero = heroes.find((h) => h.id === u.id);
      check(hero, `heroUpdate for unknown hero: ${u.id}`);
      check(!seen.has(u.id), `two heroUpdates for ${u.id}`);
      seen.add(u.id);
      const hearts = u.hearts ?? 0;
      check(isInt(hearts, -200, 200), 'heroUpdate hearts is a change such as -2 or 3');
      const addItems = itemList(u.addItems ?? [], 'addItems');
      const removeItems = itemList(u.removeItems ?? [], 'removeItems');
      const bag = [...hero.items];
      for (const item of removeItems) {
        const at = bag.indexOf(item);
        check(at !== -1, `${hero.id} does not have "${item}"`);
        bag.splice(at, 1);
      }
      check(bag.length + addItems.length <= 50, `${hero.id} is carrying too much`);
      return { id: u.id, hearts, addItems, removeItems };
    }),
    deliverFood,
    ...(scene.stinkShield !== undefined && { stinkShield: scene.stinkShield }),
  };
}

function applyUpdate(hero, update) {
  const items = [...hero.items];
  for (const item of update.removeItems) items.splice(items.indexOf(item), 1);
  const hearts = Math.max(0, Math.min(hero.maxHearts, hero.hearts + update.hearts));
  return { ...hero, hearts, items: [...items, ...update.addItems] };
}

function validateTurn(body, heroes) {
  onlyKeys(body, ['campaign', 'scene', 'submissionId', 'heroes', 'note'], 'turn');
  check(typeof body.submissionId === 'string' && /^[\w-]{8,64}$/.test(body.submissionId), 'submissionId is required');
  check(Array.isArray(body.heroes) && body.heroes.length === heroes.length, 'every hero must be in the turn');
  const turnHeroes = heroes.map((hero) => {
    const entry = body.heroes.find((h) => h?.id === hero.id);
    check(entry, `missing hero: ${hero.name}`);
    onlyKeys(entry, ['id', 'did', 'rolls', 'hearts', 'items'], hero.name);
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
    };
  });
  const note = body.note ?? '';
  check(typeof note === 'string' && note.length <= 2000, 'the note is too long');
  check(turnHeroes.some((h) => h.did) || note.trim(), 'Write what at least one hero did first');
  return { submissionId: body.submissionId, heroes: turnHeroes, note: note.trim() };
}

export class Store {
  constructor(root) {
    this.root = path.resolve(root);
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

  // Everything the players may see. Fields are picked by validation, and dm/ is never read.
  state() {
    const slug = this.active();
    if (!slug) return { campaign: null };
    const { title, overview, food } = this.#read(path.join(this.dir(slug), 'campaign.json'));
    const heroes = this.#read(path.join(this.dir(slug), 'heroes.json')).map(validateHero);
    const scenes = [];
    for (let n = 1; n <= this.#sceneCount(slug); n++) {
      const { title, blocks, ideas, heroUpdates, delivered = 0 } = this.#read(this.#numbered(slug, 'scenes', n));
      const turn = this.#turn(slug, n);
      scenes.push({
        number: n,
        title,
        blocks: blocks.map(({ speaker, text }) => ({ speaker, text })),
        ideas,
        heroUpdates,
        delivered,
        turn: turn && {
          note: turn.note,
          heroes: turn.heroes.map(({ id, did, rolls }) => ({ id, did, rolls })),
        },
      });
    }
    return {
      campaign: { slug, title, overview },
      heroes,
      scenes,
      food: food ? validateFood(food) : null,
      maps: this.#published(slug, 'maps').map(({ id, title, version }) => ({ id, title, version })),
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
    return fs.existsSync(file) ? fs.readFileSync(file) : null;
  }

  setFood(input) {
    const slug = this.active();
    check(slug, 'there is no active campaign');
    const file = path.join(this.dir(slug), 'campaign.json');
    this.#replace(file, { ...this.#read(file), food: validateFood(input) });
  }

  submitTurn(body) {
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
    const before = state.heroes.map(({ id, hearts, items }) => ({ id, hearts, items }));
    const record = { ...turn, before, submittedAt: new Date().toISOString() };
    if (!this.#createOnce(this.#numbered(slug, 'turns', n), record)) {
      if (this.#turn(slug, n).submissionId === turn.submissionId) return { scene: n, repeated: true };
      throw new StoreError('This turn was already sent', 'conflict');
    }
    this.#replace(
      path.join(this.dir(slug), 'heroes.json'),
      state.heroes.map((h) => {
        const { hearts, items } = turn.heroes.find((t) => t.id === h.id);
        return { ...h, hearts, items };
      }),
    );
    return { scene: n, repeated: false };
  }

  publishScene(input, { force = false } = {}) {
    const state = this.state();
    check(state.campaign, 'there is no active campaign');
    const slug = state.campaign.slug;
    const n = state.scenes.length;
    check(force || this.#turn(slug, n), `scene ${n} has no submitted turn yet (use --force to continue anyway)`);
    const scene = validateScene(input, state.heroes);
    check(state.food || (scene.deliverFood.length === 0 && scene.stinkShield === undefined), 'this campaign has no food goal');
    let delivered = 0;
    const heroes = state.heroes.map((h) => {
      const update = scene.heroUpdates.find((u) => u.id === h.id);
      const hero = update ? applyUpdate(h, update) : h;
      if (!scene.deliverFood.includes(h.id)) return hero;
      const items = hero.items.filter((i) => !isFood(i));
      delivered += hero.items.length - items.length;
      return { ...hero, items };
    });
    if (!this.#createOnce(this.#numbered(slug, 'scenes', n + 1), { ...scene, delivered })) throw new StoreError(`scene ${n + 1} already exists`, 'conflict');
    this.#replace(path.join(this.dir(slug), 'heroes.json'), heroes);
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
    };
  }
}
