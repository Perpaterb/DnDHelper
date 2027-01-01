import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import zlib from 'node:zlib';
import { Table, SECRET, MAP_SECRET, campaign, code, forest, jigsaw, logic, map, message, scene2, tiles, wordSearch } from './helpers.js';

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
  const state = await table.state();
  assert.equal(state.campaign, null);
  assert.deepEqual(await table.home(), { campaigns: [], characters: [] });
  assert.equal((await table.send(message())).status, 409);
});

const said = async () => (await table.chat()).messages.filter((m) => m.from === 'players');

test('US-004: the same message twice is said once, and the DM answers once', async () => {
  table.createCampaign();
  await table.sitDown();
  assert.equal((await table.send(message())).status, 200);
  await table.quiet();
  const again = await table.send(message());
  assert.equal(again.status, 200);
  assert.equal((await again.json()).repeated, true);
  assert.equal((await said()).length, 1);
  assert.equal(table.heard().filter((h) => h.said).length, 2, 'the welcome and one answer');
});

test('US-004: two devices sending at once cannot confuse the DM', async () => {
  table.createCampaign();
  await table.sitDown();
  table.script(['[Narrator] One at a time!', { wait: 300 }]);
  const all = await Promise.all([1, 2, 3, 4, 5].map((n) => table.send(message({ messageId: `message-000${n}` }))));
  assert.deepEqual(all.map((r) => r.status).sort(), [200, 409, 409, 409, 409]);
  assert.equal((await said()).length, 1);
});

test('US-004, US-020: impossible messages and rolls are refused and change nothing', async () => {
  table.createCampaign();
  await table.sitDown();
  const roll = (over) => message({ rolls: [{ hero: 'pip', die: 20, result: 14, ...over }] });
  const cases = [
    roll({ result: 21 }), roll({ result: 0 }), roll({ result: 1.5 }), roll({ die: 7, result: 3 }), roll({ hero: 'nobody' }),
    message({ who: ['nobody'] }), message({ who: ['pip', 'pip'] }), message({ text: '  ' }), message({ text: 'x'.repeat(4001) }), message({ messageId: undefined }),
    message({ campaign: 'other' }), message({ secret: 'x' }), null,
  ];
  for (const body of cases) assert.ok([400, 409].includes((await table.send(body)).status), JSON.stringify(body));
  assert.equal((await table.send(message(), 'text/plain')).status, 400);
  assert.deepEqual(await said(), []);
});

test('US-005: changes in the chat and in a scene add up, and the players are told', async () => {
  table.createCampaign();
  assert.ok(table.tool('heroes', { updates: [{ id: 'pip', hearts: -3 }] }).ok);
  assert.ok(table.tool('scene', scene2()).ok);
  const state = await table.state();
  assert.equal(state.heroes[0].hearts, 5);
  assert.deepEqual(state.heroes[0].items, ['Jam sandwich', 'Toffee boots']);
  assert.deepEqual(state.scenes[1].changes, ['Pip lost 2 hearts', 'Pip got: Toffee boots', 'Pip no longer has: Rope']);
  const { messages } = await table.chat();
  assert.deepEqual(messages.map((m) => m.lines ?? m.title), [['Pip lost 3 hearts'], 'The toffee river']);
});

test('US-005: changes that make no sense are refused, and the DM is told why', async () => {
  table.createCampaign();
  const before = await table.state();
  for (const [updates, why] of [
    [[{ id: 'pip', removeItems: ['Crown'] }], /does not have "Crown"/],
    [[{ id: 'nobody', hearts: 1 }], /unknown hero/],
    [[{ id: 'pip', nap: true }], /not a cat/],
    [[{ id: 'pip', hearts: 0 }], /changes nothing/],
  ]) {
    const r = table.tool('heroes', { updates });
    assert.equal(r.ok, false);
    assert.match(r.text, why);
  }
  assert.deepEqual(await table.state(), before);
});

test('US-005: hearts stop at zero and at the maximum', async () => {
  table.createCampaign();
  assert.ok(table.dm(['scene'], { ...scene2(), heroUpdates: [{ id: 'pip', hearts: -99 }, { id: 'luma', hearts: 99 }] }).ok);
  const { heroes } = await table.state();
  assert.deepEqual(heroes.map((h) => h.hearts), [0, 10, 10]);
});

test('US-002: characters need 2 to 6 moves and all six abilities', () => {
  const bad = [(h) => { h.moves.pop(); }, (h) => { h.moves = Array(7).fill(h.moves[0]); }, (h) => { delete h.abilities.wisdom; }, (h) => { h.armour = 0; }, (h) => { h.items.push('Food: pie'); }, (h) => { h.secret = 'x'; }];
  for (const change of bad) {
    const [pip] = campaign().heroes;
    change(pip);
    assert.equal(table.dm(['character'], pip).ok, false);
  }
  assert.ok(table.dm(['character'], campaign().heroes[0]).ok);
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

test('names cannot escape their folders', async () => {
  table.createCampaign();
  assert.equal(table.dm(['story', '../oops'], campaign().story).ok, false);
  assert.equal(table.dm(['campaign', '../oops', 'candy-volcano', 'pip', '--test']).ok, false);
  assert.equal(table.dm(['campaign', 'oops', '../campaigns/candy', 'pip', '--test']).ok, false);
  assert.equal(table.dm(['campaign', 'oops', 'candy-volcano', '../campaigns/active', '--test']).ok, false);
  assert.equal(table.dm(['character'], { ...campaign().heroes[0], id: '../oops' }).ok, false);
  assert.equal((await table.post('/api/open', { campaign: '../oops' })).status, 400);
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
  assert.ok(table.tool('heroes', { updates: [{ id: 'pip', addItems: ['Food: mouse', 'food: trout'], removeItems: ['Jam sandwich'] }, { id: 'luma', addItems: ['Food: berries'], removeItems: ['Rope', 'Jam sandwich'] }] }).ok);
  const r = table.dm(['scene'], { ...scene2(), heroUpdates: [{ id: 'pip', addItems: ['Food: crumpet'] }], deliverFood: ['pip'], stinkShield: 3 });
  assert.ok(r.ok, r.err);
  const state = await table.state();
  assert.deepEqual(state.food, { goal: 5, delivered: 3, stinkShield: 3 });
  assert.deepEqual(state.heroes.map((h) => h.items), [['Rope'], ['Food: berries'], ['Rope', 'Jam sandwich']]);
  assert.equal(state.scenes[1].delivered, 3);
  assert.ok(table.tool('heroes', { updates: [{ id: 'luma', deliverFood: true }] }).ok);
  assert.deepEqual((await table.state()).food, { goal: 5, delivered: 4, stinkShield: 3 });
});

test('US-011: a campaign without a food goal works, and can gain one', async () => {
  table.createCampaign({ food: null });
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
  assert.equal(fs.existsSync(path.join(table.dir, 'table.lock')), false);
});

const pipNow = async () => (await table.state()).heroes[0];

test('US-015: at zero hearts a cat loses one life, drops its food and wakes at the safe spot', async () => {
  table.createCats();
  assert.ok(table.dm(['map', 'forest'], forest()).ok);
  assert.ok(table.dm(['table', 'show', 'forest', 'B2']).ok);
  await table.move('pip', 5, 1);
  assert.ok(table.tool('heroes', { updates: [{ id: 'pip', hearts: -6, addItems: ['Food: mouse', 'Food: trout'], removeItems: ['Jam sandwich'] }] }).ok);
  const pip = await pipNow();
  assert.deepEqual([pip.lives, pip.hearts, pip.items], [8, 6, ['Rope']]);
  assert.ok((await table.chat()).messages[0].lines.includes('Pip lost a life and popped up somewhere safe with full hearts. 8 lives left. Dropped 2 food.'));
  const at = (await table.board()).heroes.find((h) => h.id === 'pip');
  assert.deepEqual([at.x, at.y], [1, 1]);
});

test('US-015: the story can cost a life too', async () => {
  table.createCats();
  assert.ok(table.dm(['scene'], { ...scene2(), heroUpdates: [{ id: 'pip', hearts: -99 }] }).ok);
  assert.deepEqual([(await pipNow()).lives, (await pipNow()).hearts], [8, 6]);
  assert.deepEqual((await table.state()).scenes[1].lostLives, [{ id: 'pip', lives: 8, food: 0 }]);
});

test('US-015: a last life is never taken without a farewell, and then it is the Hall of Heroes', async () => {
  table.createCats();
  const change = (over) => table.tool('heroes', { updates: [{ id: 'pip', ...over }] });
  assert.ok(change({ lives: -9 }).ok);
  assert.equal((await pipNow()).lives, 1, 'magic alone cannot take the last life');
  const before = await table.state();
  const refused = change({ hearts: -99 });
  assert.equal(refused.ok, false);
  assert.match(refused.text, /clearly warned/);
  assert.equal(table.tool('scene', { ...scene2(), heroUpdates: [{ id: 'pip', hearts: -99 }] }).ok, false);
  assert.deepEqual(await table.state(), before, 'nothing happened');
  assert.ok(table.tool('phase', { phase: 'fight', order: ['pip', 'Goose', 'luma', 'brock'], turn: 'pip' }).ok);
  assert.ok(change({ hearts: -99, farewell: 'Pip held the bridge.' }).ok);
  const state = await table.state();
  assert.deepEqual(state.heroes.map((h) => h.id), ['luma', 'brock']);
  assert.deepEqual(state.former, [{ id: 'pip', name: 'Pip', colour: '#b3541e', gone: true }]);
  const { messages, play } = await table.chat();
  assert.match(messages.at(-1).lines.join(), /Hall of Heroes\. Pip held the bridge\./);
  assert.deepEqual([play.order, play.turn], [['Goose', 'luma', 'brock'], 'Goose']);
  const kept = table.character('pip');
  assert.deepEqual([kept.lives, kept.retired.how, kept.retired.campaign], [0, 'Pip held the bridge.', 'The Candy Volcano']);
  assert.match(table.dm(['join', 'pip']).err, /Hall of Heroes/);
  assert.equal(table.dm(['campaign', 'two', 'candy-volcano', 'pip', '--test']).ok, false);
  // Unless it was a mistake.
  assert.equal(table.dm(['revive', 'luma']).ok, false);
  assert.ok(table.dm(['revive', 'pip']).ok);
  assert.ok(table.dm(['join', 'pip']).ok);
  const back = (await table.state()).heroes.find((h) => h.id === 'pip');
  assert.deepEqual([back.lives, back.hearts, (await table.state()).former], [1, 6, []]);
});

test('US-015: heroes who are not cats have no lives, naps or sleepiness', async () => {
  table.createCampaign();
  assert.equal(table.tool('heroes', { updates: [{ id: 'pip', nap: true }] }).ok, false);
  assert.ok(table.tool('heroes', { updates: [{ id: 'pip', hearts: -10 }] }).ok);
  assert.ok(table.dm(['scene'], { ...scene2(), heroUpdates: [] }).ok);
  const pip = await pipNow();
  assert.deepEqual([pip.hearts, pip.lives, pip.sleepy], [0, undefined, undefined]);
  assert.equal(table.dm(['scene', '--force'], { ...scene2(), heroUpdates: [{ id: 'pip', lives: 1 }] }).ok, false);
});

test('US-016: cats get sleepier each scene up to 3, and a nap fixes it', async () => {
  table.createCats();
  const calm = { ...scene2(), heroUpdates: [] };
  for (let n = 1; n <= 4; n++) {
    assert.ok(table.dm(['scene', '--force'], calm).ok);
    assert.equal((await pipNow()).sleepy, Math.min(3, n));
  }
  const nap = (hearts) => assert.ok(table.tool('heroes', { updates: [{ id: 'pip', hearts, nap: true }] }).ok);
  nap(-3);
  assert.deepEqual([(await pipNow()).sleepy, (await pipNow()).hearts], [0, 5]);
  assert.ok(table.dm(['scene'], calm).ok);
  assert.deepEqual((await table.state()).heroes.map((h) => h.sleepy), [1, 3, 3]);
  // Two hearts, but never more than full.
  nap(0);
  assert.equal((await pipNow()).hearts, 6);
});

test('US-016: a box fills the hearts of the one cat who stops on it, and hides in the dark', async () => {
  table.createCats();
  assert.ok(table.dm(['map', 'forest'], forest()).ok);
  for (const square of ['D2', 'B5']) assert.ok(table.dm(['table', 'box', square, '--map=forest']).ok);
  assert.equal(table.dm(['table', 'box', 'A1', '--map=forest']).ok, false);
  assert.ok(table.dm(['table', 'show', 'forest', 'B2']).ok);
  assert.ok(table.dm(['scene', '--force'], { ...scene2(), heroUpdates: ['pip', 'luma'].map((id) => ({ id, hearts: -4 })) }).ok);
  assert.deepEqual((await table.board()).boxes, [{ x: 3, y: 1, squashed: false }]);
  assert.equal((await table.move('pip', 5, 1)).satInBox, false); // walked straight over it
  assert.equal((await pipNow()).hearts, 2);
  assert.equal((await table.move('pip', 3, 1)).satInBox, true);
  assert.deepEqual([(await pipNow()).hearts, (await pipNow()).boxesSat], [6, 1]);
  assert.equal((await table.board()).boxes[0].squashed, true);
  // Luma may have started on this square, so step away first.
  await table.move('luma', 5, 1);
  assert.equal((await table.move('luma', 3, 1)).satInBox, false);
  assert.equal((await table.state()).heroes[1].hearts, 2);
});

test('US-017: a secret code is always the same paw for the same letter, and can be started', async () => {
  table.createCampaign();
  for (let n = 1; n <= 5; n++) {
    const r = table.dm(['puzzle', `code-${n}`], code());
    assert.ok(r.ok, r.err);
  }
  const { puzzles } = await table.state();
  assert.equal(puzzles.length, 5);
  const words = code().message.split(' ');
  for (const p of puzzles) {
    assert.deepEqual(p.words.map((w) => w.length), words.map((w) => w.length));
    const pairs = new Set(words.flatMap((w, i) => [...w].map((l, j) => `${l}${p.words[i][j]}`)));
    const letters = new Set(words.join(''));
    assert.equal(pairs.size, letters.size);
    assert.equal(new Set([...pairs].map((x) => x.slice(1))).size, letters.size);
    for (const word of p.words) assert.ok(word.some((mark) => p.given[mark]), 'a word with nothing to start from');
    for (const [mark, letter] of Object.entries(p.given)) assert.ok(pairs.has(letter + mark));
    assert.ok(Object.keys(p.given).length < letters.size);
    assert.ok(!JSON.stringify(p).includes('SMELL'));
  }
});

test('US-017: a logic mystery must have exactly one answer, which only the DM gets', async () => {
  table.createCampaign();
  const r = table.dm(['puzzle', 'sardine'], logic());
  assert.ok(r.ok, r.err);
  const kept = JSON.parse(fs.readFileSync(path.join(table.dir, 'candy/dm/puzzles/sardine.json'), 'utf8'));
  assert.deepEqual(kept.answer, [['Dot', 'cricket', 'log'], ['Fig', 'cheese', 'hat'], ['Moth', 'sardine', 'box']]);
  const [shown] = (await table.state()).puzzles;
  assert.ok(shown.clues.every((c) => typeof c === 'string'));
  assert.ok(!('answer' in shown));
  const bad = [
    [{ ...logic(), clues: logic().clues.slice(0, 2) }, /more than one answer/],
    [{ ...logic(), clues: [...logic().clues, { text: 'No.', rule: ['is', 'Dot', 'box'] }] }, /contradict/],
    [{ ...logic(), clues: [...logic().clues, { text: 'Huh?', rule: ['is', 'Dot', 'moon'] }] }, /clue rule/],
  ];
  for (const [puzzle, why] of bad) {
    const refused = table.dm(['puzzle', 'bad'], puzzle);
    assert.equal(refused.ok, false);
    assert.match(refused.err, why);
  }
});

test('US-018: one hairball a scene at most, and only the DM knows if it is strange', async () => {
  table.createCats();
  await table.restart({ DND_HAIRBALLS: '1' });
  assert.ok(table.dm(['map', 'forest'], forest()).ok);
  assert.ok(table.dm(['table', 'show', 'forest', 'B2']).ok);
  await table.move('luma', 4, 1);
  assert.deepEqual((await table.board()).hairball, { scene: 1, hero: 'luma', x: 4, y: 1 });
  await table.move('pip', 5, 1);
  assert.equal((await table.board()).hairball.hero, 'luma');
  await table.sitDown();
  await table.send(message());
  await table.quiet();
  const state = await table.state();
  assert.equal(state.scenes[0].hairball, 'luma');
  assert.ok(!JSON.stringify([state, await table.board(), await table.chat()]).includes('strange'));
  assert.equal(typeof JSON.parse(table.dm(['status']).out).hairball.strange, 'boolean');
  assert.ok(table.dm(['scene'], { ...scene2(), heroUpdates: [] }).ok);
  assert.equal((await table.board()).hairball, null);
  assert.match(table.heard().at(-1).said, /"hairballThisScene":\{"hero":"luma","strange":(true|false)\}/, 'the DM is told');
  await table.send(message({ messageId: 'message-0002' }));
  assert.ok((await table.state()).scenes[1].hairball);
});

test('US-018: hairballs happen sometimes, not always', async () => {
  table.createCats();
  await table.restart({ DND_HAIRBALLS: '0.5' });
  await table.sitDown();
  for (let n = 1; n <= 30; n++) {
    table.script([{ tool: ['scene', { ...scene2(), heroUpdates: [] }] }, '[Narrator] On you go.']);
    assert.equal((await table.send(message({ messageId: `message-${n}-long` }))).status, 200);
    await table.quiet();
  }
  const made = Object.values(JSON.parse(fs.readFileSync(path.join(table.dir, 'candy/dm/hairballs.json'), 'utf8')));
  assert.ok(made.length > 0 && made.length < 30, String(made.length));
});
