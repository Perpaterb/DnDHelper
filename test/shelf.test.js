import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { Table, SECRET, campaign, forest, hero, message, scene2, wordSearch } from './helpers.js';

let table;
beforeEach(async () => { table = await new Table().start(); });
afterEach(() => table.close());
const ok = (r) => assert.ok(r.ok, r.err ?? r.text);
// Every file and what is in it, to prove nothing changed.
const everything = (...at) => execFileSync('bash', ['-c', 'find . -type f | sort | xargs md5sum'], { cwd: path.join(table.base, ...at), encoding: 'utf8' });
const change = (over) => table.tool('heroes', { updates: [{ id: 'pip', ...over }] });

test('US-022: home lists campaigns and characters, and gives no secrets away', async () => {
  table.createCampaign();
  ok(table.dm(['campaign', 'try', 'candy-volcano', 'luma', '--test', '--title=Just trying']));
  const home = await table.home();
  assert.deepEqual(home.campaigns.map((c) => [c.slug, c.title, c.story, c.test, c.open, c.running, c.heroes.map((h) => h.name)]), [
    ['candy', 'The Candy Volcano', 'The Candy Volcano', false, true, false, ['Pip', 'Luma', 'Brock']],
    ['try', 'Just trying', 'The Candy Volcano', true, false, false, ['Luma']],
  ]);
  const luma = home.characters.find((c) => c.id === 'luma');
  assert.deepEqual(luma.playing.map((p) => [p.slug, p.test]), [['candy', false], ['try', true]]);
  assert.ok(!JSON.stringify(home).includes(SECRET));
});

test('US-022: opening another campaign stops one DM and keeps both places', async () => {
  table.createCampaign();
  ok(table.dm(['campaign', 'try', 'candy-volcano', 'luma', '--test']));
  table.script(['[Narrator] Hello candy'], [{ wait: 300 }, { tool: ['heroes', { updates: [{ id: 'luma', hearts: -1 }] }] }, '[Narrator] Too late']);
  await table.sitDown();
  assert.equal((await table.home()).campaigns[0].running, true);
  await table.send(message());
  assert.equal((await table.post('/api/open', { campaign: 'try' })).status, 200);
  await new Promise((r) => setTimeout(r, 500));
  const now = await table.chat();
  assert.deepEqual([now.talking, now.total, now.dm.status], ['try', 0, 'off']);
  assert.equal((await table.state()).heroes[0].hearts, 10, 'the old DM cannot touch the new campaign');
  assert.equal((await table.post('/api/dm', { campaign: 'candy' })).status, 409, 'an out of date page cannot start the wrong one');
  assert.equal((await table.post('/api/open', { campaign: 'nope' })).status, 400);
  await table.post('/api/open', { campaign: 'candy' });
  assert.deepEqual((await table.chat()).messages.map((m) => m.text ?? m.parts[0].text), ['Hello candy', 'We climb the hill']);
});

test('US-022: a late change from a DM who was stopped goes to its own campaign', () => {
  table.createCampaign();
  ok(table.dm(['campaign', 'try', 'candy-volcano', 'luma', '--test']));
  ok(table.dm(['use', 'try']));
  table.env.DND_ACTIVE = 'candy';
  ok(change({ hearts: -2 }));
  const hearts = (slug) => JSON.parse(fs.readFileSync(path.join(table.dir, slug, 'heroes.json'), 'utf8')).map((h) => h.hearts);
  assert.deepEqual([hearts('candy'), hearts('try')], [[8, 10, 10], [10]]);
});

test('US-023: a real campaign changes the character, but hearts, sleepiness and food stay behind', () => {
  table.createCats();
  ok(change({ hearts: -2, addItems: ['Golden bell', 'Food: mouse'] }));
  ok(table.tool('scene', { ...scene2(), heroUpdates: [] }));
  ok(change({ lives: -3 }));
  const pip = table.character('pip');
  assert.deepEqual([pip.items, pip.lives, pip.maxHearts], [['Rope', 'Jam sandwich', 'Golden bell'], 6, 6]);
  assert.ok(!('hearts' in pip) && !('sleepy' in pip));
});

test('US-023: a test campaign changes nothing about the character, not even at the very end', () => {
  table.createCats();
  ok(table.dm(['campaign', 'try', 'candy-volcano', 'pip', '--test']));
  ok(table.dm(['use', 'try']));
  const before = everything('characters');
  ok(change({ addItems: ['Golden bell'], lives: -9 }));
  ok(table.tool('grow', { id: 'pip', heart: true, why: 'Testing' }));
  ok(table.tool('diary', { id: 'pip', entry: 'Tested' }));
  ok(change({ hearts: -99, farewell: 'Bye' }));
  assert.equal(everything('characters'), before);
});

test('US-023: characters grow, one thing at a time and within limits, and it goes in the diary', async () => {
  table.createCats();
  const grow = (over) => table.tool('grow', { id: 'pip', why: 'Tamed the goose', ...over });
  ok(grow({ ability: 'charisma' }));
  ok(grow({ heart: true }));
  ok(grow({ move: { name: 'Goose Whisper', what: 'Calm a goose.', roll: 'Roll a d20.' } }));
  ok(grow({ move: { name: 'smoke bomb', what: 'Bigger poof.', roll: 'Roll a d20 and add 4.' } }));
  ok(table.tool('diary', { id: 'pip', entry: 'Ate a jam sandwich' }));
  for (const bad of [{}, { heart: true, ability: 'wisdom' }, { ability: 'cooking' }, { life: true }, { id: 'nobody', heart: true }]) assert.equal(grow(bad).ok, false, JSON.stringify(bad));
  const pip = table.character('pip');
  assert.deepEqual([pip.abilities.charisma, pip.maxHearts, pip.moves.map((m) => m.name)], [0, 7, ['Spark Wrench', 'smoke bomb', 'Goose Whisper']]);
  assert.equal(pip.diary.length, 5);
  assert.deepEqual([pip.diary[4].text, pip.diary[4].campaign], ['Ate a jam sandwich', 'The Candy Volcano']);
  assert.equal((await table.state()).heroes[0].hearts, 7);
  for (let n = 0; n < 6; n++) ok(grow({ ability: 'strength' }));
  assert.equal(grow({ ability: 'strength' }).ok, false);
});

test('US-023: a character joins for a day, and leaves with what they earned', async () => {
  table.createCampaign();
  ok(table.dm(['map', 'forest'], forest()));
  ok(table.dm(['table', 'show', 'forest', 'B2']));
  ok(table.dm(['character'], hero('mika', 'Mika', '#225588')));
  ok(table.dm(['join', 'mika']));
  const spots = (await table.board()).heroes.map((h) => `${h.x},${h.y}`);
  assert.equal(new Set(spots).size, 4, 'on the map, on a square of their own');
  assert.equal(table.dm(['join', 'mika']).ok, false);
  ok(table.tool('heroes', { updates: [{ id: 'mika', addItems: ['Silver whistle', 'Food: fish'] }] }));
  await table.sitDown();
  await table.send(message({ who: ['mika'] }));
  await table.quiet();
  assert.match(table.heard().at(-1).said, /^Mika: We climb the hill/);
  ok(table.dm(['leave', 'mika']));
  const state = await table.state();
  assert.deepEqual(state.heroes.map((h) => h.id), ['pip', 'luma', 'brock']);
  assert.deepEqual(state.former.map((f) => f.name), ['Mika']);
  assert.equal((await table.board()).heroes.length, 3);
  assert.deepEqual(table.character('mika').items, ['Rope', 'Jam sandwich', 'Silver whistle']);
  assert.deepEqual((await table.chat()).messages.filter((m) => m.lines).map((m) => m.lines[0]), ['Mika has joined the adventure', 'Mika got: Silver whistle, Food: fish', 'Mika has gone home']);
});

test('US-023: one real campaign at a time, and changes from the terminal reach it', async () => {
  table.createCampaign();
  const again = table.dm(['campaign', 'two', 'candy-volcano', 'pip']);
  assert.match(again.err, /already playing in The Candy Volcano/);
  ok(table.dm(['leave', 'pip']));
  ok(table.dm(['campaign', 'two', 'candy-volcano', 'pip']));
  assert.equal(table.dm(['join', 'pip']).ok, false);
  const better = { ...campaign().heroes[1], maxHearts: 8, about: 'Brand new.' };
  assert.equal(table.dm(['character'], better).ok, false, 'needs --force');
  ok(table.tool('heroes', { updates: [{ id: 'luma', addItems: ['Food: pie'] }] }));
  ok(table.dm(['character', '--force'], better));
  const luma = (await table.state()).heroes.find((h) => h.id === 'luma');
  assert.deepEqual([luma.about, luma.hearts, luma.items.at(-1)], ['Brand new.', 8, 'Food: pie']);
});

test('US-024: a story plays again and again, and playing never changes it', async () => {
  const { heroes, story } = campaign();
  for (const h of heroes) ok(table.dm(['character'], h));
  ok(table.dm(['story', 'volcano'], { ...story, food: { goal: 5 } }));
  ok(table.dm(['map', 'forest', '--story=volcano'], forest()));
  ok(table.dm(['puzzle', 'herbs', '--story=volcano'], wordSearch()));
  ok(table.dm(['table', 'show', 'forest', 'B2', '--story=volcano']));
  ok(table.dm(['table', 'creature', 'rex', 'H6', 'dog', 'Sleepy dog', '--story=volcano']));
  ok(table.dm(['table', 'box', 'D2', '--story=volcano']));
  const original = everything('stories');
  ok(table.dm(['campaign', 'one', 'volcano', 'pip', 'luma']));
  const fresh = await table.state();
  const freshBoard = await table.board();
  assert.deepEqual([freshBoard.heroes.length, fresh.puzzles.length, fresh.food.goal], [2, 1, 5]);
  assert.match(table.dm(['table', 'status']).out, /Sleepy dog/);
  await table.move('pip', 3, 1);
  await table.move('pip', 7, 1);
  ok(table.tool('scene', scene2()));
  ok(table.tool('remember', { note: 'The goose is the king' }));
  ok(table.tool('map', { action: 'remove', id: 'rex' }));
  ok(table.tool('character', { name: 'Goose', about: 'A goose' }));
  assert.equal(everything('stories'), original);
  ok(table.dm(['campaign', 'two', 'volcano', 'brock']));
  ok(table.dm(['use', 'two']));
  const second = await table.state();
  const board = await table.board();
  assert.deepEqual([second.scenes.length, second.heroes.map((h) => h.id), second.characters.map((c) => c.name)], [1, ['brock'], ['Narrator', 'Old Tam']]);
  assert.deepEqual([board.boxes, board.map.version], [freshBoard.boxes, freshBoard.map.version], 'the box is not squashed and the dark is back');
  assert.equal(table.dm(['campaign', 'two', 'volcano', 'brock', '--test']).ok, false, 'an existing campaign is never written over');
});

test('US-024: a campaign starts fresh even if the story was tried out while it was made', async () => {
  table.createCampaign();
  const volcano = '--story=candy-volcano';
  ok(table.dm(['map', 'forest', volcano], forest()));
  ok(table.dm(['table', 'show', 'forest', 'B2', volcano]));
  ok(table.dm(['table', 'box', 'D2', volcano]));
  const file = path.join(table.base, 'stories', 'candy-volcano', 'dm', 'table.json');
  const tried = JSON.parse(fs.readFileSync(file, 'utf8'));
  tried.boards.forest.boxes[0].squashed = true;
  tried.boards.forest.explored = tried.boards.forest.explored.map((r) => '1'.repeat(r.length));
  fs.writeFileSync(file, JSON.stringify(tried));
  ok(table.dm(['campaign', 'two', 'candy-volcano', 'pip', '--test']));
  const fresh = JSON.parse(fs.readFileSync(path.join(table.dir, 'two', 'dm', 'table.json'), 'utf8')).boards.forest;
  assert.equal(fresh.boxes[0].squashed, false);
  assert.ok(fresh.explored.join('').includes('0'), 'the dark is back');
});

test('US-025: the two real campaigns are set up as asked', () => {
  const root = path.join(import.meta.dirname, '..');
  const read = (...at) => JSON.parse(fs.readFileSync(path.join(root, ...at), 'utf8'));
  // The test one may be deleted one day, and characters come and go, so only what must stay true.
  const real = read('campaigns', 'great-food-quest', 'campaign.json');
  assert.ok(!real.test);
  const story = read('stories', 'great-food-quest', 'heroes.json');
  assert.deepEqual(story, [], 'a story has no characters');
  const opening = JSON.stringify(read('stories', 'great-food-quest', 'scenes', '001.json'));
  for (const f of fs.readdirSync(path.join(root, 'characters'))) assert.ok(!opening.includes(read('characters', f).name), 'the opening names nobody');
});
