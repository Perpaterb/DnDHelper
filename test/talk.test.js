import test from 'node:test';
import assert from 'node:assert/strict';
import { Table } from './helpers.js';
import { tidy } from '../lib/listen.js';
import { rollLine } from '../lib/talk.js';

const sit = async (t) => {
  const table = await new Table().start();
  t.after(() => table.close());
  table.createCampaign();
  return table;
};
const sound = (seconds, loud = 8000) => Buffer.from(Int16Array.from({ length: seconds * 16000 }, (_, i) => (i % 40 < 20 ? loud : -loud)).buffer);

test('US-028: names are put right, and other words are left alone', () => {
  const names = ['Sand Storm', 'Red Paw', 'Thistlewhisk', 'Bolt', 'Burr', 'Granny Lint'];
  assert.equal(tidy(' Sandstorm and red paw ask thistle whisk, not granny lint.', names), 'Sand Storm and Red Paw ask Thistlewhisk, not Granny Lint.');
  assert.equal(tidy('I bolt the door and pick off a burr. Sandstorms are bad.', names), 'I bolt the door and pick off a burr. Sandstorms are bad.');
  assert.equal(tidy('[BLANK_AUDIO] (laughing) ', names), '');
});

test('US-028: sound comes back as words, and bad sound is refused', async (t) => {
  const table = await sit(t);
  const listen = (body, type = 'application/octet-stream') => fetch(`${table.url}/api/listen`, { method: 'POST', headers: { 'Content-Type': type }, body });
  const before = (await (await fetch(`${table.url}/api/chat`)).json()).total;
  assert.deepEqual(await (await listen(sound(1))).json(), { text: 'Old Tam waves at the Goose.' });
  assert.deepEqual(await (await listen(sound(1, 50))).json(), { text: '' }, 'silence is not guessed at');
  assert.equal((await listen(sound(1), 'text/plain')).status, 400);
  assert.equal((await listen(sound(70))).status, 400);
  assert.equal((await listen(sound(55))).status, 503);
  assert.equal((await listen(sound(1))).status, 200, 'a refusal does not block the next one');
  assert.equal((await (await fetch(`${table.url}/api/chat`)).json()).total, before, 'nothing is sent by itself');
});

test('US-029: creatures roll fair dice that the players see, with critical hits and fails', async (t) => {
  const table = await sit(t);
  const roll = (input) => table.tool('roll', input);
  const seen = new Set();
  for (let i = 0; i < 12; i++) {
    const r = roll({ rolls: Array(8).fill({ who: 'Goose', die: 4, why: 'for damage' }) });
    assert.equal(r.ok, true);
    for (const { result } of JSON.parse(r.text)) seen.add(result);
  }
  assert.deepEqual([...seen].sort(), [1, 2, 3, 4], 'every side comes up, and nothing else');
  for (const die of [6, 8, 10, 12, 20, 100]) {
    const [r] = JSON.parse(roll({ rolls: [{ who: 'Goose', die, add: 2, why: 'to peck' }] }).text);
    assert.ok(r.result >= 1 && r.result <= die);
    assert.equal(r.total, r.result + 2);
  }
  const chat = async () => (await (await fetch(`${table.url}/api/chat`)).json()).messages;
  const last = (await chat()).at(-1);
  assert.equal(last.from, 'game');
  assert.match(last.lines[0], /^Goose rolled \d+ on a d100 plus 2 is \d+ to peck$/);
  const count = (await chat()).length;
  assert.equal(roll({ secret: true, rolls: [{ who: 'Goose', die: 20, why: 'to hide' }] }).ok, true);
  assert.equal((await chat()).length, count, 'a secret roll is not shown');
  for (const bad of [{ who: 'Pip' }, { who: 'pip' }, { die: 7 }, { add: 50 }]) assert.equal(roll({ rolls: [{ who: 'Goose', die: 20, why: 'to peck', ...bad }] }).ok, false, JSON.stringify(bad));

  const line = (over) => rollLine({ who: 'Goose', die: 20, add: 0, why: 'to peck', result: 9, ...over });
  assert.equal(line(), 'Goose rolled 9 on a d20 to peck');
  assert.equal(line({ result: 20, add: 3 }), 'Goose rolled 20 on a d20 plus 3 is 23 to peck. Critical hit!');
  assert.equal(line({ result: 1 }), 'Goose rolled 1 on a d20 to peck. Critical fail!');
  assert.equal(line({ die: 4, result: 1 }), 'Goose rolled 1 on a d4 to peck');
});
