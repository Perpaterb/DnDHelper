import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { Table, SECRET, campaign, scene2, turn } from './helpers.js';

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
