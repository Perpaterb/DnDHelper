import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { Table, SECRET, campaign, message, scene2 } from './helpers.js';

let table;
beforeEach(async () => { table = await new Table().start(); });
afterEach(() => table.close());
const said = async () => (await table.chat()).messages.filter((m) => m.from === 'players');

test('US-019: the DM has the whole story, and no way to touch anything but the game', async () => {
  table.createCampaign();
  table.tool('remember', { note: 'Old Tam is scared of jam' });
  table.env.ANTHROPIC_API_KEY = 'not-this-one';
  await table.restart({});
  await table.sitDown();
  const [started, opening] = table.heard();
  assert.ok(started.briefing.includes(SECRET));
  assert.ok(started.briefing.includes('Old Tam is scared of jam'));
  assert.match(opening.said, /just sat down/);
  const flag = (name) => started.args[started.args.indexOf(name) + 1];
  assert.equal(flag('--tools'), '', 'none of the usual tools');
  assert.equal(flag('--allowedTools'), 'mcp__dm');
  assert.equal(flag('--permission-mode'), 'dontAsk');
  assert.equal(flag('--setting-sources'), '');
  assert.ok(started.args.includes('--strict-mcp-config'));
  assert.equal(started.secretFileMode, 0o600);
  assert.equal(started.key, null, 'uses the normal login');
});

test('US-019: what the DM writes to itself never reaches the players', async () => {
  table.createCampaign();
  table.script([`Let me check. ${SECRET}`, { tool: ['look'] }, `Right, ${SECRET}.\n[Narrator] The hill **rumbles** \u2014 loudly.\n[Old Tam] Not again!`]);
  const { messages } = await table.sitDown();
  assert.deepEqual(messages.map((m) => m.parts), [[{ speaker: 'Narrator', text: 'The hill rumbles, loudly.' }, { speaker: 'Old Tam', text: 'Not again!' }]]);
  assert.ok(!JSON.stringify([await table.chat(), await table.state()]).includes(SECRET));
});

test('US-019: a DM who forgets the name tags is asked again, and only once', async () => {
  table.createCampaign();
  table.script(['Hello everyone'], ['[Narrator] Hello everyone']);
  assert.equal((await table.sitDown()).messages[0].parts[0].text, 'Hello everyone');
  assert.match(table.heard().at(-1).said, /could not see any of that/);
  table.script(['mumble'], ['mumble']);
  await table.send(message());
  assert.equal((await table.quiet()).dm.status, 'stopped');
});

test('US-019: when the DM stops, the page is told why and nothing said is lost', async () => {
  table.createCampaign();
  table.script(['[Narrator] Hello'], ['[Narrator] You climb', { die: 'the battery fell out' }]);
  await table.sitDown();
  await table.send(message());
  const broken = await table.quiet();
  assert.deepEqual([broken.dm.status, broken.dm.problem], ['stopped', 'the battery fell out']);
  assert.equal(broken.messages.at(-1).parts[0].text, 'You climb');
  assert.equal((await table.send(message({ messageId: 'message-0002' }))).status, 409);
  table.script(['[Narrator] Where were we?'], [{ fail: 'You have reached your limit' }]);
  await table.sitDown();
  await table.send(message({ messageId: 'message-0003' }));
  assert.equal((await table.quiet()).dm.problem, 'You have reached your limit');
  await table.sitDown();
  assert.match(table.heard().at(-1).said, /interrupted before answering/);
  await table.restart({ DND_CLAUDE: '/nowhere/claude' });
  assert.equal((await table.sitDown()).dm.problem, 'Claude Code was not found on this computer.');
  assert.equal((await said()).length, 2);
});

test('US-019: planning a new campaign keeps its conversation, and the old one is untouched', async () => {
  table.createCampaign();
  const { scene, title, overview, heroes } = campaign();
  const made = { id: 'moon-goats', title: 'Moon Goats', overview, heroes, scene, secrets: 'The moon is an egg', foodGoal: 7 };
  assert.equal(table.tool('new_campaign', made).ok, false, 'not while another is being played');
  table.script(['[Narrator] Where does it happen?'], [{ tool: ['new_campaign', made] }, '[Narrator] Off you go!']);
  await table.sitDown({ fresh: true });
  let state = await table.state();
  assert.deepEqual([state.campaign, state.planning], [null, true]);
  assert.match(table.heard()[0].briefing, /Planning a new campaign/);
  assert.equal((await table.send({ ...message(), campaign: 'planning', text: 'On the moon' })).status, 200);
  const chat = await table.quiet();
  assert.equal(chat.talking, 'moon-goats');
  assert.deepEqual(chat.messages.map((m) => m.text ?? m.parts[0].text), ['Where does it happen?', 'On the moon', 'Off you go!']);
  state = await table.state();
  assert.deepEqual([state.campaign.title, state.food.goal, state.planning], ['Moon Goats', 7, false]);
  assert.ok(!JSON.stringify(state).includes('egg'));
  await table.sitDown({ campaign: 'candy' });
  assert.equal((await table.state()).campaign.title, title);
  assert.equal((await table.post('/api/dm', { campaign: '../oops' })).status, 400);
});

test('US-020: a fight needs everyone in the order, and turns belong to someone in it', async () => {
  table.createCampaign();
  const phase = (input) => table.tool('phase', input);
  assert.equal(phase({ phase: 'dancing' }).ok, false);
  assert.equal(phase({ phase: 'home', turn: 'pip' }).ok, false);
  assert.match(phase({ phase: 'fight', order: ['pip', 'Goose'] }).text, /also needs: luma, brock/);
  assert.ok(phase({ phase: 'fight', order: ['luma', 'Goose', 'pip', 'brock'] }).ok);
  assert.equal((await table.chat()).play.turn, 'luma');
  assert.ok(phase({ phase: 'fight', turn: 'Goose' }).ok);
  assert.equal(phase({ phase: 'fight', turn: 'nobody' }).ok, false);
  assert.deepEqual((await table.chat()).play, { phase: 'fight', order: ['luma', 'Goose', 'pip', 'brock'], turn: 'Goose', rolls: [] });
  await table.restart({});
  assert.equal((await table.chat()).play.turn, 'Goose', 'still the same after a restart');
  assert.ok(phase({ phase: 'home' }).ok);
  assert.deepEqual((await table.chat()).play, { phase: 'home', order: [], turn: null, rolls: [] });
});

test('US-021: everyone is listed once, in the order we met them, and players are never in it', async () => {
  table.createCampaign();
  const names = async () => (await table.state()).characters.map((c) => c.name);
  assert.deepEqual(await names(), ['Narrator', 'Old Tam'], 'from the opening scene');
  assert.ok(table.tool('character', { name: 'Grumpy Goose', about: 'A goose', learned: ['Hates jam'], voice: 'am_santa' }).ok);
  assert.equal(table.tool('character', { name: 'Pip' }).ok, false);
  assert.match(table.tool('character', { name: 'Gander', voice: 'am_santa' }).text, /already has that voice/);
  assert.equal(table.tool('scene', { ...scene2(), blocks: [{ speaker: 'pip', text: 'Hi' }] }).ok, false);
  table.script(['[Zed the Bold] Who goes there?\n[Pip] Me!\n[old tam] It is only Pip.\n[Zed] Oh.']);
  const { messages } = await table.sitDown();
  assert.deepEqual(await names(), ['Narrator', 'Old Tam', 'Grumpy Goose', 'Zed the Bold']);
  assert.deepEqual(messages[0].parts.map((p) => [p.speaker, p.hero]), [['Zed the Bold', undefined], ['Pip', 'pip'], ['Old Tam', undefined], ['Zed the Bold', undefined]]);
  const { characters } = await table.state();
  assert.equal(new Set(characters.map((c) => c.voice)).size, 4, 'four different voices');
  assert.equal((await table.post('/api/voice', { id: 'grumpy-goose', voice: 'bf_lily' })).status, 200);
  assert.equal((await table.post('/api/voice', { id: 'grumpy-goose', voice: 'nope' })).status, 400);
  assert.ok(table.tool('character', { name: 'grumpy goose', learned: ['Hates jam', 'Loves cheese'], voice: 'am_puck' }).ok);
  const goose = (await table.state()).characters[2];
  assert.deepEqual([goose.voice, goose.knows], ['bf_lily', ['Hates jam', 'Loves cheese']], 'the DM cannot undo the voice the family chose');
});

test('US-006: only characters have voices, and each has its own', async () => {
  table.createCampaign();
  const speak = (speaker, text) => table.post('/api/speak', { speaker, text });
  const sound = await speak('Old Tam', 'Not again!');
  assert.equal(sound.headers.get('content-type'), 'audio/wav');
  assert.equal(Buffer.from(await sound.arrayBuffer()).toString('latin1', 0, 4), 'RIFF');
  await (await speak('Narrator', 'Rumble.')).arrayBuffer();
  await (await speak('Narrator', 'Rumble.')).arrayBuffer();
  const spoken = table.spoken();
  assert.equal(spoken.length, 2, 'the same words are not made twice');
  assert.notEqual(spoken[0].voice, spoken[1].voice);
  for (const [who, words] of [['Pip', 'Hello'], ['Nobody', 'Hello'], ['Narrator', ''], ['Narrator', 'x'.repeat(501)]]) assert.equal((await speak(who, words)).status, 400);
  assert.equal((await speak('Narrator', 'BROKEN')).status, 503);
});

test('US-009: every message is on disk before the DM answers, and a torn line loses only itself', async () => {
  table.createCampaign();
  await table.sitDown();
  table.script([{ wait: 400 }, '[Narrator] Oof.']);
  await table.send(message());
  const file = path.join(table.dir, 'candy/chat.jsonl');
  assert.ok(fs.readFileSync(file, 'utf8').includes('We climb the hill'));
  await table.quiet();
  fs.appendFileSync(file, '{"from":"players","te');
  await table.restart({});
  assert.equal((await table.chat()).total, 3);
  await table.sitDown();
  assert.equal((await table.chat()).total, 4, 'the next message starts on a fresh line');
});

test('US-009: the backup button saves to GitHub, says so, and owns up when it cannot', async () => {
  table.createCampaign();
  assert.deepEqual(await (await fetch(`${table.url}/api/backup`)).json(), { available: false }, 'a copy without a backup script cannot back up');
  const remote = path.join(table.base, 'remote.git');
  const git = (...args) => execFileSync('git', ['-C', table.base, ...args], { encoding: 'utf8' });
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', remote]);
  execFileSync('git', ['init', '-q', '-b', 'main', table.base]);
  git('config', 'user.name', 'Test');
  git('config', 'user.email', 'test@example.com');
  git('remote', 'add', 'origin', remote);
  fs.mkdirSync(path.join(table.base, 'scripts'));
  fs.copyFileSync(path.join(import.meta.dirname, '../scripts/backup.sh'), path.join(table.base, 'scripts/backup.sh'));
  const look = async () => (await fetch(`${table.url}/api/backup`)).json();
  const save = async () => (await table.post('/api/backup', {})).json();
  assert.deepEqual(await look(), { available: true, last: null, waiting: true });
  const first = await save();
  assert.deepEqual([first.saved, first.waiting], [true, false]);
  assert.ok(Date.now() - new Date(first.last) < 60_000);
  table.tool('remember', { note: 'New' });
  assert.equal((await look()).waiting, true);
  fs.renameSync(remote, `${remote}.away`);
  const failed = await save();
  assert.deepEqual([failed.saved, failed.waiting], [false, true]);
  fs.renameSync(`${remote}.away`, remote);
  assert.deepEqual([(await save()).saved, (await look()).waiting], [true, false]);
});
