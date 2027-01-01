import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import zlib from 'node:zlib';
import { Table, SECRET, MAP_SECRET, campaign, forest, jigsaw, map, scene2, tiles, turn, wordSearch } from './helpers.js';

let table;
beforeEach(async () => { table = await new Table().start(); });
afterEach(() => table.close());

const rawGet = (path) => new Promise((resolve, reject) => {
  http.get({ host: 'localhost', port: new URL(table.url).port, path }, (res) => {
    let body = '';
    res.on('data', (d) => { body += d; });
    res.on('end', () => resolve({ status: res.statusCode, body }));
  }).on('error', reject);
});

test('with no campaign the state says so', async () => {
  assert.deepEqual(await table.state(), { campaign: null });
  assert.equal((await table.send(turn())).status, 409);
});

test('US-004: the same submission twice is one turn, a different one is refused', async () => {
  table.createCampaign();
  assert.equal((await table.send(turn())).status, 200);
  const again = await table.send(turn());
  assert.equal(again.status, 200);
  assert.equal((await again.json()).repeated, true);
  assert.equal((await table.send(turn({ submissionId: 'submission-2' }))).status, 409);
  assert.deepEqual(table.turns(), ['001.json']);
});

test('US-004: two devices sending at once make one turn', async () => {
  table.createCampaign();
  const all = await Promise.all([1, 2, 3, 4, 5].map((n) => table.send(turn({ submissionId: `submission-${n}` }))));
  assert.deepEqual(all.map((r) => r.status).sort(), [200, 409, 409, 409, 409]);
  assert.deepEqual(table.turns(), ['001.json']);
});

test('US-004: impossible turns are refused and change nothing', async () => {
  table.createCampaign();
  const bad = (change) => { const t = turn(); change(t.heroes[0], t); return t; };
  const cases = [
    bad((h) => { h.rolls = [{ die: 20, result: 21 }]; }),
    bad((h) => { h.rolls = [{ die: 7, result: 3 }]; }),
    bad((h) => { h.hearts = 11; }),
    bad((h) => { h.hearts = -1; }),
    bad((h) => { h.items = [42]; }),
    bad((h, t) => { t.heroes.pop(); }),
    bad((h, t) => { for (const x of t.heroes) x.did = ' '; }),
    null,
  ];
  const before = await table.state();
  for (const body of cases) assert.ok([400, 409].includes((await table.send(body)).status), JSON.stringify(body));
  assert.equal((await table.send(turn(), 'text/plain')).status, 400);
  assert.deepEqual(await table.state(), before);
  assert.deepEqual(table.turns(), []);
});

test('US-005: story changes are applied on top of what the players changed', async () => {
  table.createCampaign();
  const t = turn();
  t.heroes[0].hearts = 7;
  await table.send(t);
  assert.ok(table.dm(['scene'], scene2()).ok);
  const pip = (await table.state()).heroes[0];
  assert.equal(pip.hearts, 5);
  assert.deepEqual(pip.items, ['Jam sandwich', 'Toffee boots']);
});

test('US-005: hearts stop at zero and at the maximum', async () => {
  table.createCampaign();
  await table.send(turn());
  assert.ok(table.dm(['scene'], { ...scene2(), heroUpdates: [{ id: 'pip', hearts: -99 }, { id: 'luma', hearts: 99 }] }).ok);
  const { heroes } = await table.state();
  assert.deepEqual(heroes.map((h) => h.hearts), [0, 10, 10]);
});

test('US-005: the DM cannot continue before the turn is sent, unless forced', async () => {
  table.createCampaign();
  assert.equal(table.dm(['scene'], scene2()).ok, false);
  assert.equal((await table.state()).scenes.length, 1);
  assert.ok(table.dm(['scene', '--force'], scene2()).ok);
  assert.equal((await table.send(turn())).status, 409);
});

test('US-002: heroes need 2 to 4 moves and all six abilities', () => {
  for (const change of [(h) => { h.moves.pop(); }, (h) => { delete h.abilities.wisdom; }, (h) => { h.armour = 0; }]) {
    const c = campaign();
    change(c.heroes[0]);
    assert.equal(table.dm(['new', 'candy'], c).ok, false);
  }
});

test('US-008: secrets are never served, and stray secret fields are refused', async () => {
  table.createCampaign();
  assert.equal(table.dm(['scene', '--force'], { ...scene2(), secret: SECRET }).ok, false);
  for (const path of ['/', '/app.js', '/api/state', '/campaigns/candy/dm/secrets.md', '/dm/secrets.md', '/../campaigns/candy/dm/secrets.md', '/%2e%2e/campaigns/candy/dm/secrets.md', '/candy/dm/secrets.md', `/..${table.dir}/candy/dm/secrets.md`]) {
    const { status, body } = await rawGet(path);
    assert.ok(!body.includes(SECRET), path);
    if (path.includes('secrets')) assert.equal(status, 404, path);
  }
});

test('a campaign name cannot escape the campaigns folder', () => {
  assert.equal(table.dm(['new', '../oops'], campaign()).ok, false);
});

// Looks in all eight directions, without using the puzzle maker's own search.
function timesFound(grid, word) {
  let count = 0;
  for (let y = 0; y < grid.length; y++) for (let x = 0; x < grid.length; x++) for (const dx of [-1, 0, 1]) for (const dy of [-1, 0, 1]) {
    if (!dx && !dy) continue;
    let read = '';
    for (let i = 0; i < word.length; i++) read += grid[y + dy * i]?.[x + dx * i] ?? '?';
    if (read === word) count++;
  }
  return count;
}

test('US-010: every word is in the word search exactly once, easy or hard', async () => {
  table.createCampaign();
  for (const hard of [false, true]) {
    for (let n = 1; n <= 5; n++) {
      const r = table.dm(['puzzle', `herbs-${hard ? 'hard' : 'easy'}-${n}`], { ...wordSearch(), hard });
      assert.ok(r.ok, r.err);
    }
  }
  const { puzzles } = await table.state();
  assert.equal(puzzles.length, 10);
  for (const p of puzzles) {
    for (const word of [...wordSearch().words, 'HONEY']) assert.equal(timesFound(p.grid, word), 1, `${word} in ${p.id}`);
  }
});

test('US-010: answers stay with the DM', async () => {
  table.createCampaign();
  for (const [name, puzzle] of [['herbs', wordSearch()], ['message', tiles()], ['picture', jigsaw()]]) {
    const r = table.dm(['puzzle', name], puzzle);
    assert.ok(r.ok, r.err);
  }
  const state = await table.state();
  // The hidden word belongs in the letter grid, and nowhere else.
  assert.equal(timesFound(state.puzzles.find((p) => p.id === 'herbs').grid, 'HONEY'), 1);
  const shown = JSON.stringify(state, (key, value) => (key === 'grid' ? undefined : value));
  for (const answer of ['HONEY', 'LOOK', 'UNDER', 'LEDGE', 'answer']) assert.ok(!shown.includes(answer), answer);
  assert.ok(fs.readFileSync(path.join(table.dir, 'candy/dm/puzzles/herbs.json'), 'utf8').includes('HONEY'));
  for (const url of ['/puzzles/herbs.json', '/dm/puzzles/herbs.json', '/puzzles/../dm/puzzles/herbs.json', '/puzzles/herbs.png']) assert.equal((await rawGet(url)).status, 404, url);
});

test('US-010: puzzles that cannot work are refused', async () => {
  table.createCampaign();
  const bad = [
    { ...wordSearch(), words: ['CAT', 'CATMINT', 'MOSS'] },
    { ...wordSearch(), words: ['MOSS', 'DAISY', 'lower'] },
    { ...tiles(), words: [{ word: 'AAA', clue: 'x' }] },
    { ...jigsaw(), cols: 3 },
    { ...tiles(), answer: 'oops' },
  ];
  for (const puzzle of bad) assert.equal(table.dm(['puzzle', 'bad'], puzzle).ok, false, JSON.stringify(puzzle));
  assert.deepEqual((await table.state()).puzzles, []);
});

test('US-007: secrets never reach the picture or the page', async () => {
  table.createCampaign();
  assert.ok(table.dm(['map', 'home'], map()).ok);
  assert.ok(!JSON.stringify(await table.state()).includes(MAP_SECRET));
  const file = path.join(table.dir, 'candy/maps/home.png');
  const withSecrets = fs.readFileSync(file);
  const { secrets, ...plain } = map();
  assert.equal(table.dm(['map', 'home'], plain).ok, false, 'replacing needs --force');
  assert.ok(table.dm(['map', 'home', '--force'], plain).ok);
  assert.ok(withSecrets.equals(fs.readFileSync(file)), 'the picture is the same with and without secrets');
  plain.labels[0].text = 'Changed';
  assert.ok(table.dm(['map', 'home', '--force'], plain).ok);
  assert.ok(!withSecrets.equals(fs.readFileSync(file)), 'a visible change does change the picture');
  assert.equal((await rawGet('/maps/home.json')).status, 404);
});

test('US-007: a maze always has a way through', () => {
  for (const seed of ['a', 'b', 'c']) {
    const { rows, start, end } = JSON.parse(table.dm(['maze', '31', '17', seed]).out);
    const reached = new Set([String(start)]);
    for (const at of reached) {
      const [x, y] = at.split(',').map(Number);
      for (const [a, b] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) if (rows[b]?.[a] === '.') reached.add(`${a},${b}`);
    }
    assert.ok(reached.has(String(end)), seed);
    assert.equal(reached.size, rows.join('').split('.').length - 1, 'no walled-off squares');
  }
});

test('US-011: delivering food empties the chosen sacks, adds up, and magic hides stink', async () => {
  table.createCampaign();
  const t = turn();
  t.heroes[0].items = ['Rope', 'Food: mouse', 'food: trout'];
  t.heroes[1].items = ['Food: berries'];
  await table.send(t);
  const r = table.dm(['scene'], { ...scene2(), heroUpdates: [{ id: 'pip', addItems: ['Food: crumpet'] }], deliverFood: ['pip'], stinkShield: 3 });
  assert.ok(r.ok, r.err);
  const state = await table.state();
  assert.deepEqual(state.food, { goal: 5, delivered: 3, stinkShield: 3 });
  assert.deepEqual(state.heroes.map((h) => h.items), [['Rope'], ['Food: berries'], ['Rope', 'Jam sandwich']]);
  assert.equal(state.scenes[1].delivered, 3);
  assert.ok(table.dm(['scene', '--force'], { ...scene2(), heroUpdates: [], deliverFood: ['luma'] }).ok);
  assert.deepEqual((await table.state()).food, { goal: 5, delivered: 4, stinkShield: 3 });
});

test('US-011: a campaign without a food goal works, and can gain one', async () => {
  const { food, ...plain } = campaign();
  assert.ok(table.dm(['new', 'candy'], plain).ok);
  assert.equal((await table.state()).food, null);
  assert.equal(table.dm(['scene', '--force'], { ...scene2(), deliverFood: ['pip'] }).ok, false);
  assert.ok(table.dm(['food'], { goal: 20 }).ok);
  assert.deepEqual((await table.state()).food, { goal: 20, delivered: 0, stinkShield: 0 });
});

const ok = (r) => assert.ok(r.ok, r.err);
const tableNow = () => fetch(`${table.url}/api/table`).then((r) => r.json());
const move = (hero, x, y, over = {}) => fetch(`${table.url}/api/move`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ map: 'forest', hero, x, y, ...over }) })
  .then(async (r) => ({ status: r.status, ...await r.json() }));
const setUpForest = () => {
  table.createCampaign();
  ok(table.dm(['map', 'forest'], forest()));
  ok(table.dm(['table', 'show', 'forest', 'B2']));
};
const where = async (id) => { const { x, y } = (await tableNow()).heroes.find((h) => h.id === id); return [x, y]; };

// Reads pixels using only the PNG rules the server's blanked pictures use (RGB or RGBA, filter 1).
function readPng(png) {
  const width = png.readUInt32BE(16);
  const bytes = png[25] === 6 ? 4 : 3;
  const parts = [];
  for (let at = 8; at < png.length; at += png.readUInt32BE(at) + 12) if (png.toString('latin1', at + 4, at + 8) === 'IDAT') parts.push(png.subarray(at + 8, at + 8 + png.readUInt32BE(at)));
  const raw = zlib.inflateSync(Buffer.concat(parts));
  const stride = width * bytes + 1;
  return (x, y) => {
    assert.equal(raw[y * stride], 1);
    const sum = [0, 0, 0];
    for (let i = 0; i <= x; i++) for (let c = 0; c < 3; c++) sum[c] = (sum[c] + raw[y * stride + 1 + i * bytes + c]) & 255;
    return sum.join();
  };
}
const DARK = '16,24,27';

test('US-014: hidden squares are blank in the picture itself, and clear when explored', async () => {
  table.createCampaign();
  ok(table.dm(['map', 'forest'], forest()));
  const get = async () => readPng(Buffer.from(await (await fetch(`${table.url}/maps/forest.png`)).arrayBuffer()));
  const centre = (pixel, x, y) => pixel(x * 80 + 40, y * 80 + 40);
  let pixel = await get();
  for (let y = 0; y < 7; y++) for (let x = 0; x < 9; x++) assert.equal(centre(pixel, x, y), DARK, `${x},${y}`);
  assert.equal((await table.state()).maps[0].explored, false);
  ok(table.dm(['table', 'show', 'forest', 'B2']));
  pixel = await get();
  assert.notEqual(centre(pixel, 1, 1), DARK, 'where the heroes stand');
  assert.notEqual(centre(pixel, 4, 1), DARK, 'along the corridor');
  assert.equal(centre(pixel, 7, 5), DARK, 'around the corner');
  assert.equal(centre(pixel, 1, 4), DARK, 'behind the trees');
  const before = (await table.state()).maps[0].version;
  assert.equal((await move('pip', 5, 1)).status, 200);
  assert.equal((await move('pip', 7, 1)).status, 200);
  pixel = await get();
  assert.notEqual(centre(pixel, 7, 5), DARK, 'down the next corridor');
  assert.equal(centre(pixel, 1, 4), DARK, 'still behind the trees');
  assert.notEqual((await table.state()).maps[0].version, before);
});

test('US-013: players cannot walk through walls, water, or into the unknown', async () => {
  setUpForest();
  const start = await where('pip');
  for (const [x, y] of [[0, 0], [1, 2], [7, 5], [1, 4], [99, 1], [-1, 1], [1.5, 1]]) assert.equal((await move('pip', x, y)).status, 400, `${x},${y}`);
  assert.equal((await move('nobody', 2, 1)).status, 400);
  assert.equal((await move('pip', 2, 1, { map: 'other' })).status, 409);
  assert.equal((await move('pip', 2, 1, { jump: true })).status, 400);
  assert.deepEqual(await where('pip'), start);
});

test('US-013: the DM moves by square name, and water needs a jump', async () => {
  setUpForest();
  ok(table.dm(['table', 'move', 'pip', 'h6']));
  assert.deepEqual(await where('pip'), [7, 5]);
  assert.equal(table.dm(['table', 'move', 'pip', 'F6']).ok, false, 'the pond is in the way');
  ok(table.dm(['table', 'move', 'pip', 'F6', '--jump']));
  assert.deepEqual(await where('pip'), [5, 5]);
  assert.equal(table.dm(['table', 'move', 'pip', 'Z99']).ok, false);
});

test('US-014: creatures stay secret until seen, and stop a hero who spots them', async () => {
  setUpForest();
  ok(table.dm(['table', 'creature', 'rex', 'H6', 'dog', 'Sleepy dog']));
  const hidden = await (await fetch(`${table.url}/api/table`)).text() + JSON.stringify(await table.state());
  assert.ok(!/rex|dog/i.test(hidden));
  ok(table.dm(['table', 'reveal', 'all']));
  assert.ok(!/rex|dog/i.test(JSON.stringify(await tableNow())), 'an uncovered map still hides a creature nobody can see');
  const met = await move('pip', 7, 4);
  assert.equal(met.stopped, 'Sleepy dog');
  assert.deepEqual([met.x, met.y], [7, 1], 'stopped at the corner, where the dog first comes into view');
  assert.deepEqual((await tableNow()).creatures, [{ id: 'rex', type: 'dog', name: 'Sleepy dog', x: 7, y: 5 }]);
  const on = await move('pip', 7, 3);
  assert.deepEqual([on.x, on.y, on.stopped], [7, 3, null], 'a creature already seen does not stop anyone');
  ok(table.dm(['table', 'remove', 'rex']));
  assert.deepEqual((await tableNow()).creatures, []);
});

test('US-012: everyone is where they were after a restart or a change of map', async () => {
  setUpForest();
  ok(table.dm(['map', 'home'], map()));
  await move('pip', 4, 1);
  const before = await tableNow();
  await table.stop();
  await table.start();
  assert.deepEqual(await tableNow(), before);
  ok(table.dm(['table', 'show', 'home', 'B2']));
  assert.equal((await tableNow()).map.id, 'home');
  ok(table.dm(['table', 'show', 'forest']));
  assert.deepEqual(await where('pip'), [4, 1]);
});

test('US-013: the DM and the players moving at once lose nothing', async () => {
  setUpForest();
  const { spawn } = await import('node:child_process');
  const run = (args) => new Promise((done) => spawn(process.execPath, ['scripts/dm.js', ...args], { cwd: path.join(import.meta.dirname, '..'), env: table.env }).on('exit', done));
  const codes = await Promise.all([
    ...[1, 2, 3, 4].map((n) => run(['table', 'creature', `bird-${n}`, `${'BCDE'[n - 1]}2`, 'bird', `Bird ${n}`])),
    ...['pip', 'luma', 'brock'].map((id, i) => move(id, 3 + i, 1).then((r) => (r.status === 200 ? 0 : 1))),
  ]);
  assert.deepEqual(codes, [0, 0, 0, 0, 0, 0, 0]);
  const now = JSON.parse(table.dm(['table', 'status']).out);
  assert.equal(now.creatures.length, 4);
  assert.equal(fs.existsSync(path.join(table.dir, 'candy/dm/table.json.lock')), false);
});
