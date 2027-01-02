import { test as base, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { Table, SECRET, code, forest, hero, jigsaw, logic, map, scene2, tiles, wordSearch } from '../helpers.js';

const test = base.extend({
  table: async ({}, use) => {
    const table = await new Table().start();
    await use(table);
    await table.close();
  },
});
const pip = (page) => page.locator('[data-hero=pip]');
const words = (page) => page.getByLabel('What do you do?');
// Opens the page. The stand-in DM sits down by itself.
const sitDown = async (page, table) => {
  await page.goto(`${table.url}/play`);
  await expect(page.getByRole('button', { name: 'Send' })).toBeEnabled();
};
const say = async (page, text) => {
  await words(page).fill(text);
  await page.getByRole('button', { name: 'Send' }).click();
};
const shots = process.env.SHOTS;

test('US-001: a new campaign appears, and is still there after a restart', async ({ page, table }) => {
  await page.goto(`${table.url}/play`);
  await expect(page.getByText('No campaign is open')).toBeVisible();
  table.createCampaign();
  await expect(page.getByRole('heading', { name: 'The Candy Volcano' })).toBeVisible();
  await expect(page.getByText('Something is making the volcano burp toffee.')).toBeVisible();
  await table.stop();
  await expect(page.locator('#offline')).toBeVisible();
  await table.start();
  await expect(page.locator('#offline')).toBeHidden();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Smoke on the hill' })).toBeVisible();
});

test('US-002: character sheets on screen, and one A4 page each in print', async ({ page, table }) => {
  table.createCampaign();
  await page.goto(`${table.url}/play`);
  await page.getByRole('button', { name: 'Characters' }).click();
  const sheet = page.locator('.sheet').first();
  for (const words of ['Pip', '10 of 10 hearts', 'Armour 13', 'strength', 'charisma', 'Spark Wrench', 'Roll a d20 and add 4.', 'Jam sandwich']) await expect(sheet).toContainText(words);
  await expect(sheet.locator('.abilities dt')).toHaveCount(6);
  if (shots) await page.screenshot({ path: `${shots}/heroes.png`, fullPage: true });
  const pdf = await page.pdf({ preferCSSPageSize: true });
  if (shots) fs.writeFileSync(`${shots}/sheets.pdf`, pdf);
  const source = pdf.toString('latin1');
  expect(source.match(/\/Type\s*\/Page\b/g)).toHaveLength(3);
  expect(source).toMatch(/\/MediaBox\s*\[0 0 59[45](\.\d+)? 84[12]/);
});

test('US-003: scene, speakers and ideas show, update by themselves, and can be reread', async ({ page, table }) => {
  table.createCampaign();
  await page.goto(`${table.url}/play`);
  await expect(page.locator('#scene blockquote')).toContainText('Old Tam');
  await expect(page.locator('.ideas li')).toHaveText(['Climb the hill', 'Ask Old Tam', 'or anything you can think of!']);
  await expect(page.locator('#scene')).not.toContainText(/\b(null|false|undefined)\b/);
  if (shots) await page.screenshot({ path: `${shots}/story.png`, fullPage: true });
  table.dm(['scene', '--force'], scene2());
  await expect(page.getByRole('heading', { name: 'The toffee river' })).toBeVisible();
  await page.getByLabel('Scene', { exact: true }).selectOption('1');
  await expect(page.locator('#scene')).toContainText('The ground wobbles.');
  await page.getByRole('button', { name: 'Back to now' }).click();
  await expect(page.locator('#scene')).toContainText('Pip slips and lands in toffee.');
});

test('US-004: say what we do, as a hero or as everyone, once, and keep it through a refresh', async ({ page, table }) => {
  table.createCampaign();
  await sitDown(page, table);
  await words(page).fill('Throws <b>jam</b> at the volcano');
  await page.getByRole('button', { name: 'Pip', exact: true }).click();
  await page.reload();
  await expect(words(page)).toHaveValue('Throws <b>jam</b> at the volcano');
  await expect(page.getByRole('button', { name: 'Pip', exact: true })).toHaveAttribute('aria-pressed', 'true');
  table.script([{ wait: 500 }, '[Narrator] Splat.']);
  await page.getByRole('button', { name: 'Send' }).dblclick();
  await expect(page.locator('.bubble.players')).toHaveText('PipThrows <b>jam</b> at the volcano');
  await expect(words(page)).toHaveValue('');
  await expect(page.getByText('Splat.')).toBeVisible();
  await words(page).pressSequentially('We run');
  await words(page).press('Enter');
  await expect(page.locator('.bubble.players').last()).toHaveText('EveryoneWe run');
  await expect(page.locator('.bubble.players')).toHaveCount(2);
});

test('US-005: the DM hears what we said, changes the heroes and moves the story on', async ({ page, table }) => {
  table.createCampaign();
  await sitDown(page, table);
  const next = scene2();
  next.heroUpdates[0].hearts = -10;
  table.script(['[Narrator] Whoops!', { tool: ['heroes', { updates: [{ id: 'luma', hearts: -3 }] }] }, { tool: ['scene', next] }, '[Narrator] Now what?']);
  await say(page, 'Pip slides down the hill');
  await expect(page.getByRole('heading', { name: 'The toffee river' })).toBeVisible();
  expect(table.heard().filter((h) => h.said).at(-1).said).toContain('The family: Pip slides down the hill');
  await expect(page.locator('.game-line')).toContainText(['Luma lost 3 hearts', 'New scene: The toffee river']);
  await expect(page.locator('.changes li')).toHaveText(['Pip lost 10 hearts', 'Pip got: Toffee boots', 'Pip no longer has: Rope']);
  await expect(pip(page)).toContainText('Knocked out!');
  await expect(page.locator('[data-hero=luma]')).toContainText('7 of 10 hearts');
  await page.getByRole('button', { name: 'Characters' }).click();
  await expect(page.locator('.sheet').first()).toContainText('Knocked out!');
});

test('US-008: secrets never reach the browser', async ({ page, table }) => {
  table.createCampaign();
  const bodies = [];
  page.on('response', async (r) => { if (r.status() === 200) bodies.push(await r.text().catch(() => '')); });
  await page.goto(`${table.url}/play`);
  await expect(page.getByRole('heading', { name: 'Smoke on the hill' })).toBeVisible();
  expect(bodies.length).toBeGreaterThan(2);
  expect(bodies.join('\n')).not.toContain(SECRET);
});

test('US-004: fits a phone without sideways scrolling', async ({ page, table }) => {
  table.createCampaign();
  table.tool('phase', { phase: 'fight', order: ['pip', 'luma', 'brock', 'A goose with a very long name indeed'] });
  await page.setViewportSize({ width: 375, height: 800 });
  await sitDown(page, table);
  for (const view of ['Story', 'Characters']) {
    await page.getByRole('button', { name: view, exact: true }).click();
    if (shots) await page.screenshot({ path: `${shots}/phone-${view}.png`, fullPage: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth), view).toBeLessThanOrEqual(375);
  }
});

const pages = async (page) => (await page.pdf({ preferCSSPageSize: true })).toString('latin1').match(/\/Type\s*\/Page\b/g).length;
const publish = (table, kind, name, input) => {
  const r = table.dm([kind, name], input);
  expect(r.ok, r.err).toBe(true);
};

test('US-007: a map appears by itself and downloads as a PNG', async ({ page, table }) => {
  table.createCampaign();
  await page.goto(`${table.url}/play`);
  await page.getByRole('button', { name: 'Maps' }).click();
  await expect(page.getByText('No maps yet')).toBeVisible();
  publish(table, 'map', 'home', map());
  const picture = page.getByRole('img', { name: 'Map: Home camp' });
  await expect(picture).toBeVisible();
  await expect.poll(() => picture.evaluate((i) => [i.naturalWidth, i.naturalHeight])).toEqual([640, 320]);
  const waiting = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Download for Tableslayer' }).click();
  const download = await waiting;
  expect(download.suggestedFilename()).toBe('home.png');
  const png = fs.readFileSync(await download.path());
  expect(png.subarray(1, 4).toString()).toBe('PNG');
  expect(png.equals(fs.readFileSync(`${table.dir}/candy/maps/home.png`))).toBe(true);
});

test('US-010: three kinds of puzzle show, and each prints alone on one A4 page', async ({ page, table }) => {
  table.createCampaign();
  publish(table, 'puzzle', 'herbs', { ...wordSearch(), size: 15 });
  publish(table, 'puzzle', 'message', tiles());
  publish(table, 'puzzle', 'picture', jigsaw());
  await page.addInitScript(() => { window.print = () => {}; });
  await page.goto(`${table.url}/play`);
  await page.getByRole('button', { name: 'Puzzles' }).click();
  await expect(page.locator('.grid td')).toHaveCount(225);
  await expect(page.locator('[data-puzzle=herbs]')).toContainText('Bees make it.');
  await expect(page.locator('.tile')).toHaveCount(14);
  await expect(page.locator('.piece')).toHaveCount(8);
  // The hidden word belongs in the letter grid, and nowhere else.
  const outsideGrid = await page.locator('#view-puzzles').evaluate((view) => {
    const copy = view.cloneNode(true);
    copy.querySelector('.grid').remove();
    return copy.textContent;
  });
  expect(outsideGrid).toContain('CATMINT');
  expect(outsideGrid).not.toMatch(/HONEY|UNDER|\bnull\b|\bfalse\b/);
  for (const name of ['herbs', 'message', 'picture']) {
    const card = page.locator(`[data-puzzle=${name}]`);
    await card.getByRole('button', { name: 'Print this puzzle' }).click();
    expect(await pages(page), name).toBe(1);
    await page.evaluate(() => dispatchEvent(new Event('afterprint')));
  }
  expect(await pages(page)).toBe(3);
});

test('US-010: the jigsaw pieces fit together with no gaps or overlaps', async ({ page, table }) => {
  table.createCampaign();
  publish(table, 'puzzle', 'picture', jigsaw());
  await page.goto(`${table.url}/play`);
  await page.getByRole('button', { name: 'Puzzles' }).click();
  await expect(page.locator('.piece')).toHaveCount(8);
  // Put every piece back where it belongs, then see how many cover each of many points.
  const covers = await page.evaluate(() => {
    const [cols, rows] = [4, 2];
    // Measured at 1000 times the size: Chrome's hit test is too coarse for shapes one unit wide.
    const big = 1000;
    const pieces = [...document.querySelectorAll('.piece')].map((g) => {
      const shape = g.querySelector(':scope > path').cloneNode();
      shape.setAttribute('d', shape.getAttribute('d').replace(/-?\d*\.?\d+(e-?\d+)?/g, (v) => v * big));
      g.append(shape);
      return { n: Number(g.dataset.piece), shape };
    });
    const counts = {};
    for (let x = 0.013; x < cols; x += 0.037) for (let y = 0.011; y < rows; y += 0.037) {
      const count = pieces.filter(({ n, shape }) => shape.isPointInFill(new DOMPoint((x - (n % cols)) * big, (y - Math.floor(n / cols)) * big))).length;
      counts[count] = (counts[count] ?? 0) + 1;
    }
    return counts;
  });
  expect(Object.keys(covers)).toEqual(['1']);
  expect(covers[1]).toBeGreaterThan(5000);
});

test('US-010: a 25-piece jigsaw prints on one page with pieces big enough to cut out', async ({ page, table }) => {
  table.createCampaign();
  const picture = { title: 'Meadow', rows: Array(10).fill('.'.repeat(10)) };
  publish(table, 'puzzle', 'big', { type: 'jigsaw', title: 'Big one', intro: 'Tricky!', cols: 5, rows: 5, picture });
  await page.goto(`${table.url}/play`);
  await page.getByRole('button', { name: 'Puzzles' }).click();
  await expect(page.locator('.piece')).toHaveCount(25);
  const pdf = (await page.pdf({ format: 'A4' })).toString('latin1');
  expect(pdf.match(/\/Type\s*\/Page\b/g)).toHaveLength(1);
  // A4 inside its 14 mm margins is just over 680 pixels wide, at 96 pixels to 25.4 mm.
  await page.setViewportSize({ width: 680, height: 1000 });
  await page.emulateMedia({ media: 'print' });
  const millimetres = await page.locator('.jigsaw.whole').evaluate((svg) => (svg.getScreenCTM().a * 25.4) / 96);
  expect(millimetres).toBeGreaterThan(33);
});

test('US-011: the meter moves when food is found, and after a delivery', async ({ page, table }) => {
  table.createCampaign();
  await page.goto(`${table.url}/play`);
  const meter = page.locator('#meter');
  await expect(meter).toContainText('Food Stone: 0 of 5');
  await expect(meter).toContainText('No stink roll needed');
  expect(table.tool('heroes', { updates: [{ id: 'pip', addItems: ['Food: mouse', 'Food: trout'] }] }).ok).toBe(true);
  await expect(meter).toContainText('Carrying 2');
  await expect(meter).toContainText('Stink: 2');
  await expect(meter).toContainText('You need more than 4');
  expect(table.tool('heroes', { updates: [{ id: 'pip', deliverFood: true }] }).ok).toBe(true);
  await expect(meter).toContainText('Food Stone: 2 of 5');
  await expect(meter).toContainText('Stink: 0');
  await expect(page.locator('.game-line').last()).toContainText('You put 2 pieces of food on the Food Stone');
});

const setUpForest = (table, create = 'createCampaign') => {
  table[create]();
  publish(table, 'map', 'forest', forest());
  expect(table.dm(['table', 'show', 'forest', 'B2']).ok).toBe(true);
};
const cat = (page, id) => page.locator(`[data-token=hero-${id}]`);
// The middle of a square on the screen, counting columns and rows from zero.
const spot = async (page, x, y) => {
  const box = await page.locator('#squares').boundingBox();
  return [box.x + ((x + 0.5) * box.width) / 9, box.y + ((y + 0.5) * box.height) / 7];
};

test('US-012: the table screen fills the window, has no menus and updates by itself', async ({ page, table }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto(`${table.url}/table`);
  await expect(page.getByText('No map on the table yet')).toBeVisible();
  setUpForest(table);
  await expect(cat(page, 'pip')).toBeVisible();
  await expect(page.locator('nav, header, form')).toHaveCount(0);
  const board = await page.locator('#board').boundingBox();
  expect(board.height).toBeGreaterThan(890);
  expect(await page.evaluate(() => [document.documentElement.scrollWidth <= innerWidth, document.documentElement.scrollHeight <= innerHeight])).toEqual([true, true]);
  const began = Date.now();
  table.dm(['table', 'move', 'pip', 'H6']);
  await expect(cat(page, 'pip')).toHaveAttribute('data-square', 'H6');
  expect(Date.now() - began).toBeLessThan(2000);
  await page.getByRole('button', { name: 'Full screen' }).click();
  await expect.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(true);
  await expect(page.getByRole('button', { name: 'Full screen' })).toBeHidden();
});

test('US-013: coordinates on every side, drag a cat, or tap it and tap a square', async ({ page, table }) => {
  setUpForest(table);
  await page.goto(`${table.url}/table`);
  await expect(page.locator('#names .column').first()).toHaveText('A');
  await expect(page.locator('#names .column')).toHaveCount(18);
  await expect(page.locator('#names .row')).toHaveCount(14);
  await expect(cat(page, 'luma')).toBeVisible();
  table.dm(['table', 'move', 'pip', 'B2']);
  await expect(cat(page, 'pip')).toHaveAttribute('data-square', 'B2');
  const colours = await page.locator('.hero circle').evaluateAll((all) => all.map((c) => c.getAttribute('fill')));
  expect(new Set(colours).size).toBe(3);

  await page.mouse.move(...await spot(page, 1, 1));
  await page.mouse.down();
  await page.mouse.move(...await spot(page, 4, 1), { steps: 6 });
  await page.mouse.up();
  await expect(cat(page, 'pip')).toHaveAttribute('data-square', 'E2');

  await page.waitForTimeout(700); // let the walk finish before tapping the cat
  await page.mouse.click(...await spot(page, 4, 1));
  await expect(page.getByRole('status')).toContainText('tap where to go');
  await page.mouse.click(...await spot(page, 5, 1));
  await expect(cat(page, 'pip')).toHaveAttribute('data-square', 'F2');

  await page.waitForTimeout(700);
  await page.mouse.click(...await spot(page, 5, 1));
  await page.mouse.click(...await spot(page, 5, 2));
  await expect(page.getByRole('status')).toContainText('cannot walk there');
  await expect(cat(page, 'pip')).toHaveAttribute('data-square', 'F2');
});

test('US-013: a phone shows squares big enough for a finger', async ({ page, table }) => {
  setUpForest(table);
  await page.setViewportSize({ width: 375, height: 700 });
  await page.goto(`${table.url}/table`);
  await expect(cat(page, 'pip')).toBeVisible();
  expect((await cat(page, 'pip').boundingBox()).width).toBeGreaterThanOrEqual(42);
});

test('US-014: a creature appears when a cat can see it, and the Maps page follows along', async ({ page, table }) => {
  table.createCampaign();
  publish(table, 'map', 'forest', forest());
  await page.goto(`${table.url}/play`);
  await page.getByRole('button', { name: 'Maps' }).click();
  await expect(page.getByText('Nobody has explored here yet.')).toBeVisible();
  expect(table.dm(['table', 'creature', 'rex', 'H6', 'dog', 'Sleepy dog', '--map=forest']).ok).toBe(true);
  expect(table.dm(['table', 'show', 'forest', 'B2']).ok).toBe(true);
  await expect(page.getByRole('img', { name: 'Map: Dark forest' })).toBeVisible();

  await page.goto(`${table.url}/table`);
  await expect(cat(page, 'pip')).toBeVisible();
  await expect(page.locator('.creature')).toHaveCount(0);
  table.dm(['table', 'move', 'pip', 'H2']);
  await expect(page.locator('.creature')).toHaveText('Sleepy dog');
  await expect(page.getByRole('status')).toContainText('Look out! Sleepy dog!');
});

test('US-014: moving on the map does not interrupt someone typing', async ({ page, table }) => {
  setUpForest(table);
  await sitDown(page, table);
  await words(page).click();
  await page.keyboard.type('Creeps al');
  const updated = page.waitForResponse(async (r) => r.url().endsWith('/api/state') && r.status() === 200);
  table.dm(['table', 'move', 'pip', 'H6']);
  await updated;
  await page.waitForTimeout(300);
  await expect(words(page)).toBeFocused();
  await page.keyboard.type('ong');
  await expect(words(page)).toHaveValue('Creeps along');
});

test('US-015: a cat loses a life, and the page says so', async ({ page, table }) => {
  table.createCats();
  await page.goto(`${table.url}/play`);
  await expect(pip(page)).toContainText('9 lives');
  table.tool('heroes', { updates: [{ id: 'pip', hearts: -6 }] });
  await expect(page.locator('.game-line')).toContainText('Pip lost a life and popped up somewhere safe with full hearts. 8 lives left.');
  await expect(pip(page)).toContainText('8 lives');
  expect(table.dm(['scene'], { ...scene2(), heroUpdates: [{ id: 'luma', hearts: -6 }] }).ok).toBe(true);
  await expect(page.locator('.changes')).toContainText('Luma lost a life');
  await page.getByRole('button', { name: 'Characters' }).click();
  await expect(page.locator('.sheet').first()).toContainText('8 lives');
  await expect(page.locator('.sheet').first()).toContainText('6 of 6 hearts');
  if (shots) await page.screenshot({ path: `${shots}/cat-sheets.png`, fullPage: true });
  expect(await pages(page)).toBe(3);
});

test('US-016: yawning shows, and a nap fixes it', async ({ page, table }) => {
  table.createCats();
  for (let n = 0; n < 3; n++) table.dm(['scene'], { ...scene2(), heroUpdates: [] });
  await page.goto(`${table.url}/play`);
  await expect(pip(page)).toContainText('Yawning! The DM takes 2 off every roll');
  table.tool('heroes', { updates: [{ id: 'pip', nap: true }] });
  await expect(pip(page)).toContainText('Wide awake');
  await expect(page.locator('.game-line').last()).toContainText('Pip had a cat nap and woke up fresh');
});

test('US-016: sitting in a box fills the hearts, without interrupting someone typing', async ({ page, table, context }) => {
  setUpForest(table, 'createCats');
  expect(table.dm(['table', 'box', 'F2']).ok).toBe(true);
  table.tool('heroes', { updates: [{ id: 'pip', hearts: -4 }] });
  await sitDown(page, table);
  await expect(pip(page)).toContainText('2 of 6 hearts');
  await words(page).pressSequentially('I see a b');
  const board = await context.newPage();
  await board.goto(`${table.url}/table`);
  await expect(board.locator('.floor.box')).toHaveCount(1);
  await cat(board, 'pip').click();
  await board.mouse.click(...await spot(board, 5, 1));
  await expect(board.locator('#say')).toHaveText('If I fits, I sits! Pip has full hearts again.');
  await expect(board.locator('.floor.squashed')).toHaveCount(1);
  await expect(pip(page)).toContainText('6 of 6 hearts');
  await expect(words(page)).toBeFocused();
  await page.keyboard.type('ox');
  await expect(words(page)).toHaveValue('I see a box');
});

test('US-017: the secret code and the logic mystery each print on one A4 page', async ({ page, table }) => {
  table.createCampaign();
  publish(table, 'puzzle', 'paws', code());
  publish(table, 'puzzle', 'sardine', logic());
  await page.goto(`${table.url}/play`);
  await page.getByRole('button', { name: 'Puzzles' }).click();
  const paws = page.locator('[data-puzzle=paws]');
  await expect(paws.locator('.code-word')).toHaveCount(5);
  const given = await paws.locator('.code-word').evaluateAll((words) => words.map((w) => [...w.querySelectorAll('.slot')].filter((x) => x.textContent).length));
  expect(Math.min(...given)).toBeGreaterThan(0);
  const sardine = page.locator('[data-puzzle=sardine]');
  await expect(sardine).toContainText('Who licked the sardine?');
  await expect(sardine.locator('ol li')).toHaveCount(4);
  await expect(sardine.locator('.logic .box')).toHaveCount(27); // three boxes of 3 by 3
  if (shots) await page.locator('#view-puzzles').screenshot({ path: `${shots}/brainy.png` });
  await page.evaluate(() => { window.print = () => {}; });
  for (const puzzle of [paws, sardine]) {
    await puzzle.getByRole('button', { name: 'Print this puzzle' }).click();
    expect(await pages(page)).toBe(1);
    await page.evaluate(() => dispatchEvent(new Event('afterprint')));
  }
});

test('US-018: a hairball is announced on the story page and the table', async ({ page, table, context }) => {
  await table.restart({ DND_HAIRBALLS: '1' });
  setUpForest(table, 'createCats');
  await page.goto(`${table.url}/play`);
  const board = await context.newPage();
  await board.goto(`${table.url}/table`);
  await cat(board, 'pip').click();
  await board.mouse.click(...await spot(board, 4, 1));
  await expect(board.locator('#say')).toHaveText('Hack! Hack! HAIRBALL! Pip coughed one up!');
  await expect(board.locator('.floor.hairball')).toHaveAttribute('data-square', 'E2');
  if (shots) await board.screenshot({ path: `${shots}/hairball.png` });
  await expect(page.locator('.hairball')).toContainText('Pip coughed one up');
});

test('US-019: the DM sits down by themselves, and see the reply as it is written', async ({ page, table }) => {
  table.createCampaign();
  table.script([{ slow: '[Narrator] The volcano goes burp, and then it goes burp again, much louder.\n[Old Tam] Run for it! Run as fast as your little legs can go!' }]);
  await page.goto(`${table.url}/play`);
  await expect(page.locator('.writing')).toContainText('The volcano goes');
  await expect(page.locator('.bubble.dm:not(.writing)')).toHaveCount(0);
  await expect(page.locator('#log .bubble.dm')).toContainText('little legs can go!');
  await expect(page.locator('.writing')).toHaveCount(0);
  const [scene, chat] = [await page.locator('#scene').boundingBox(), await page.locator('#chat').boundingBox()];
  expect(chat.x).toBeGreaterThan(scene.x + scene.width - 1);
  await page.reload();
  await expect(page.locator('#log')).toContainText('Run for it!');
  await table.restart({});
  await expect(page.locator('.bubble.dm:not(.writing)')).toHaveCount(2); // back again after a restart, with no button
  await expect(page.getByRole('button', { name: 'Send' })).toBeEnabled();
  await expect(page.getByRole('button', { name: /Continue|Back up/ })).toHaveCount(0);
  await expect(page.locator('#log')).toContainText('Run for it!');
});

test('US-019: the chat stays at the newest message, unless someone is reading back', async ({ page, table }) => {
  table.createCampaign();
  await sitDown(page, table);
  const send = page.getByRole('button', { name: 'Send' });
  const long = Array.from({ length: 12 }, (_, n) => `The goose tells part ${n} of a very long story about its pond.`).join(' ');
  for (let n = 1; n <= 3; n++) {
    table.script([{ slow: `[Narrator] ${long} The end of story ${n}.` }]);
    await say(page, `Tell story ${n}`);
    await expect(page.locator('.bubble.dm:not(.writing)').last()).toContainText(`story ${n}.`, { timeout: 15000 });
  }
  const fromEnd = () => page.locator('#log').evaluate((l) => l.scrollHeight - l.scrollTop - l.clientHeight);
  expect(await fromEnd()).toBeLessThan(5);
  expect((await send.boundingBox()).y + (await send.boundingBox()).height, 'Send is on the screen').toBeLessThanOrEqual(900);
  await page.locator('#log').evaluate((l) => { l.scrollTop = 0; });
  table.script(['[Narrator] Something new.']);
  await expect(send).toBeEnabled();
  await say(page, 'Hm');
  await expect(page.locator('#log')).toContainText('Something new.');
  expect(await page.locator('#log').evaluate((l) => l.scrollTop)).toBe(0);
});

test('US-019: when the DM stops, the page says why and can bring them back', async ({ page, table }) => {
  table.createCampaign();
  await sitDown(page, table);
  table.script([{ fail: 'You have reached your limit' }]);
  await say(page, 'We climb');
  await expect(page.getByRole('alert').filter({ hasText: 'You have reached your limit' })).toBeVisible();
  await expect(page.locator('.bubble.players')).toContainText('We climb');
  await page.getByRole('button', { name: 'Bring the DM back' }).click();
  await expect(page.getByRole('button', { name: 'Send' })).toBeEnabled();
});

test('US-020: phases, turns and dice boxes', async ({ page, table }) => {
  table.createCampaign();
  await sitDown(page, table);
  table.script([
    { tool: ['phase', { phase: 'fight', order: ['luma', 'Goose', 'pip', 'brock'] }] },
    { tool: ['ask_rolls', { rolls: [{ hero: 'luma', die: 20, why: 'to dodge the goose' }] }] }, '[Goose] HONK!']);
  await say(page, 'Luma pokes the goose');
  await expect(page.locator('#tags')).toContainText("Fight!Luma's turn");
  await expect(page.locator('.order li')).toHaveText(['Luma', 'Goose', 'Pip', 'Brock']);
  await expect(page.locator('.order [aria-current]')).toHaveText('Luma');
  const roll = page.getByLabel('Luma Roll a d20 to dodge the goose');
  await roll.fill('25');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.locator('#say-note')).toHaveText('That dice can only show 1 to 20.');
  await roll.fill('17');
  if (shots) await page.screenshot({ path: `${shots}/fight.png` });
  table.script([{ tool: ['phase', { phase: 'fight', turn: 'pip' }] }, '[Narrator] Dodged! Pip, what do you do?']);
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.locator('#log .bubble.players').last()).toHaveText('LumaLuma rolled 17 on a d20');
  await expect(page.locator('#tags')).toContainText("Pip's turn");
  await expect(roll).toHaveCount(0);
  expect(table.heard().filter((h) => h.said).at(-1).said).toContain('Luma rolled 17 on a d20');
  table.tool('phase', { phase: 'home' });
  await expect(page.locator('#tags')).toHaveText('Happening nowAt home');
});

test('US-021: the Characters tab, with voices and a timeline of what was said', async ({ page, table }) => {
  table.createCampaign();
  await sitDown(page, table);
  table.script([{ tool: ['character', { name: 'Goose', about: 'A very grumpy bird.', learned: ['Guards the pond'] }] }, '[Goose] HONK! My pond!\n[Narrator] She flaps about.\n[Old Tam] Oh dear.']);
  await page.getByRole('button', { name: 'Luma', exact: true }).click();
  await say(page, 'I ask the bird whose pond it is');
  await expect(page.locator('#log')).toContainText('My pond!');
  table.script(['[Narrator] The hill rumbles.']);
  await expect(page.getByRole('button', { name: 'Send' })).toBeEnabled();
  await say(page, 'Brock climbs the hill');
  await expect(page.locator('#log')).toContainText('The hill rumbles.');
  await page.getByRole('button', { name: 'Characters' }).click();
  await expect(page.locator('.character h2')).toHaveText(['Narrator', 'Old Tam', 'Goose']);
  const goose = page.locator('[data-character=goose]');
  await expect(goose).toContainText('Guards the pond');
  await goose.getByText('Everything that happened with Goose (1)').click();
  const entry = goose.locator('.timeline li');
  await expect(entry).toContainText('With Luma');
  await expect(entry.locator('.when')).toContainText(/\d{2} [A-Z][a-z]{2} \d{4}, \d+:\d{2}/);
  await expect(entry.locator('.bubble.players')).toContainText('I ask the bird whose pond it is');
  await expect(entry.locator('.bubble.players .speak')).toHaveCount(0);
  await expect(entry).toContainText('She flaps about.');
  await expect(entry).not.toContainText('Oh dear');
  const tam = page.locator('[data-character=old-tam]');
  await expect(tam.locator('summary')).toContainText('(2)'); // the opening scene, and just now
  if (shots) await page.screenshot({ path: `${shots}/characters.png`, fullPage: true });

  // Information in the narrator's voice, speech in their own, and "Hello" when it changes.
  const before = table.spoken().length;
  for (const button of await entry.locator('.speak').all()) {
    await button.click();
    await expect(button).toHaveAccessibleName('Read this aloud', { timeout: 5000 });
  }
  const { characters } = await table.state();
  const voice = (id) => characters.find((c) => c.id === id).voice;
  expect(table.spoken().slice(before)).toEqual([{ voice: voice('narrator'), text: 'Goose shouts:' }, { voice: voice('goose'), text: 'HONK! My pond!' }, { voice: voice('narrator'), text: 'She flaps about.' }]);
  await goose.getByLabel('Voice for Goose').selectOption('am_santa');
  await expect.poll(() => table.spoken().at(-1)).toEqual({ voice: 'am_santa', text: 'Hello!' });
  await page.locator('[data-character=narrator]').getByLabel('Voice for Narrator').selectOption('bm_lewis');
  await expect.poll(() => table.spoken().at(-1)).toEqual({ voice: 'bm_lewis', text: 'Hello!' });
  await page.reload();
  await page.getByRole('button', { name: 'Characters' }).click();
  await expect(goose.getByLabel('Voice for Goose')).toHaveValue('am_santa');
});

test('US-006: speaker buttons start and stop, and players have none', async ({ page, table }) => {
  table.createCampaign();
  publish(table, 'puzzle', 'sardine', logic());
  table.script(['[Narrator] First there was a rumble that went on and on and on for a very long time. Then there was another rumble, which was even longer than the first one. Then it all went quiet.\n[Old Tam] Oh dear.']);
  await sitDown(page, table);
  await say(page, 'Pip waves');
  await expect(page.locator('.bubble.players')).toBeVisible();
  await page.waitForTimeout(500);
  expect(table.spoken(), 'nothing reads itself out').toEqual([]);
  await expect(page.locator('.bubble.players .speak')).toHaveCount(0);

  const button = page.locator('.bubble.dm .speak').first();
  await button.click();
  await expect(button).toHaveAccessibleName('Stop reading');
  await button.click();
  await expect(button).toHaveAccessibleName('Read this aloud');
  await page.waitForTimeout(1500);
  expect(table.spoken().length, 'stopped before the end').toBeLessThan(4);
  // Starting another stops the first, and it runs to the end by itself.
  await button.click();
  await expect(button).toHaveAccessibleName('Stop reading');
  const scene = page.getByRole('button', { name: 'Read the whole scene aloud' });
  await scene.click();
  await expect(button).toHaveAccessibleName('Read this aloud');
  await expect.poll(() => table.spoken().at(-1).text).toBe('Not again!');
  await expect(scene).toHaveAccessibleName('Read the whole scene aloud', { timeout: 8000 });
  await page.getByRole('button', { name: 'Puzzles' }).click();
  await page.locator('[data-puzzle=sardine] ol .speak').first().click();
  await expect.poll(() => table.spoken().at(-1).text).toBe('Dot cannot stand fish or cheese.');
});

const second = (table, title) => {
  table.must(['character'], hero('mika', 'Mika', '#225588'));
  table.must(['campaign', 'again', 'candy-volcano', 'mika', `--title=${title}`]);
};

test('US-022: the home screen has two tabs, opens a campaign, and finds its way back', async ({ page, table }) => {
  table.createCats();
  second(table, 'Round two');
  await page.goto(table.url);
  await expect(page.getByText('Andrew needs to talk to Claude in the terminal')).toBeVisible();
  await expect(page.locator('nav button')).toHaveText(['Campaigns', 'Characters']);
  const card = (slug) => page.locator(`[data-campaign=${slug}]`);
  await expect(page.locator('.campaign h2')).toHaveText(['Round two', 'The Candy Volcano']);
  await expect(card('candy')).toContainText('Story: The Candy Volcano');
  await expect(card('candy').locator('.people li')).toHaveText(['Pip', 'Luma', 'Brock']);
  await page.getByRole('button', { name: 'Open The Candy Volcano' }).click();
  await expect(page.getByRole('button', { name: 'Send' })).toBeEnabled(); // straight into the game
  if (shots) await page.screenshot({ path: `${shots}/play.png` });
  const back = page.getByRole('link', { name: 'Back to home' });
  const box = await back.boundingBox();
  const others = await page.locator('nav > :not(.home)').evaluateAll((all) => Math.max(...all.map((a) => a.getBoundingClientRect().right)));
  expect(box.x, 'top right, after everything else').toBeGreaterThanOrEqual(others);
  expect(box.y).toBeLessThan(80);
  await back.click();
  await expect(card('candy')).toContainText('Playing now');
  await expect(card('again')).toContainText('This pauses The Candy Volcano and keeps its place.');
  if (shots) await page.screenshot({ path: `${shots}/home.png`, fullPage: true });
  await page.getByRole('button', { name: 'Open Round two' }).click();
  await expect(page.getByRole('heading', { name: 'Round two' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Send' })).toBeEnabled();
  await expect(page.locator('[data-hero]')).toHaveCount(1);
  await page.setViewportSize({ width: 375, height: 800 });
  await back.click();
  await expect(card('again')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test('US-022: every open screen follows the campaign being played', async ({ page, table, context }) => {
  table.createCampaign();
  second(table, 'Round two');
  table.must(['map', 'forest'], forest());
  table.must(['table', 'show', 'forest', 'B2']);
  table.must(['map', 'camp', '--campaign=again'], map());
  table.must(['table', 'show', 'camp', 'B2', '--campaign=again']);
  const [screen, phone] = [await context.newPage(), await context.newPage()];
  await screen.goto(`${table.url}/table`);
  await phone.goto(`${table.url}/play`);
  const cats = screen.locator('[data-token]');
  await expect(cats).toHaveCount(3);
  await expect(phone.getByRole('button', { name: 'Send' })).toBeEnabled();
  await words(phone).fill('Half a message');
  await page.goto(table.url);
  await page.getByRole('button', { name: 'Open Round two' }).click();
  await expect(cats).toHaveCount(1);
  await expect(cats).toHaveAttribute('data-token', 'hero-mika');
  await expect(phone.getByRole('heading', { name: 'Round two' })).toBeVisible();
  await expect(phone.locator('#party')).toHaveText(/^Mika/);
  await expect(words(phone)).toHaveValue('');
  await expect(phone.locator('#who')).toContainText('Mika');
  await page.getByRole('link', { name: 'Back to home' }).click();
  await page.getByRole('button', { name: 'Open The Candy Volcano' }).click();
  await expect(cats).toHaveCount(3);
  await expect(words(phone)).toHaveValue('Half a message');
});

test('US-023: characters at home and in a campaign, with treasures, diaries and the Hall of Heroes', async ({ page, table }) => {
  table.createCats();
  table.must(['character'], hero('mika', 'Mika', '#225588'));
  table.tool('heroes', { updates: [{ id: 'pip', addItems: ['Golden bell', ...Array.from({ length: 25 }, (_, n) => `Curious treasure number ${n}`)] }, { id: 'brock', lives: -9 }] });
  for (const name of ['Goose Whisper', 'Tail Spin', 'Big Yawn', 'Mud Slide']) table.tool('grow', { id: 'pip', why: `Practised ${name}`, move: { name, what: 'A fine trick that everybody admires.', roll: 'Roll a d20 and add 3.' } });
  table.tool('heroes', { updates: [{ id: 'brock', hearts: -99, farewell: 'Brock saved the whole village.' }] });
  await page.goto(table.url);
  await page.getByRole('button', { name: 'Characters' }).click();
  const sheet = (id) => page.locator(`[data-sheet=${id}]`);
  await expect(page.locator('.sheet')).toHaveCount(4);
  await expect(sheet('mika')).toContainText('Free for an adventure');
  await expect(sheet('pip')).toContainText('Playing in The Candy Volcano');
  await expect(sheet('pip')).toContainText('Golden bell');
  await sheet('pip').getByText('Diary (4)').click();
  await expect(sheet('pip')).toContainText('Practised Goose Whisper (Learned Goose Whisper)');
  await expect(page.locator('.hall')).toContainText('Brock saved the whole village.');
  await page.waitForTimeout(2500); // still open after the page has looked again
  await expect(sheet('pip').locator('details')).toHaveAttribute('open', '');
  if (shots) await page.screenshot({ path: `${shots}/home-characters.png`, fullPage: true });
  expect(await pages(page), 'one page each, even with six moves, and none for the Hall').toBe(3);

  await page.goto(`${table.url}/play`);
  await page.getByRole('button', { name: 'Characters' }).click();
  await expect(page.locator('.sheet h2')).toHaveText(['Pip', 'Luma']);
  await expect(page.getByText('In the Hall of Heroes: Brock')).toBeVisible();
  await expect(page.locator('.character h2')).toHaveText(['Narrator', 'Old Tam']);
  const order = await page.locator('#view-characters').innerText();
  expect(order.indexOf('Our heroes')).toBeLessThan(order.indexOf('People we have met'));
  expect(await pages(page)).toBe(2);
  table.must(['join', 'mika']);
  await expect(page.locator('.sheet h2')).toHaveText(['Pip', 'Luma', 'Mika']);
  await page.getByRole('button', { name: 'Story' }).click();
  await expect(page.locator('.game-line').last()).toContainText('Mika has joined the adventure');
});

test('US-024: two campaigns play the same story with different characters', async ({ page, table }) => {
  table.createCampaign();
  second(table, 'Round two');
  table.tool('scene', scene2());
  await page.goto(table.url);
  await expect(page.locator('[data-campaign=candy]')).toContainText('Up to: The toffee river');
  await expect(page.locator('[data-campaign=again]')).toContainText('Up to: Smoke on the hill');
  await page.getByRole('button', { name: 'Open Round two' }).click();
  await expect(page.getByRole('heading', { name: 'Smoke on the hill' })).toBeVisible();
  await expect(page.locator('#party')).toHaveText(/^Mika/);
});

test('US-025: our own two campaigns open, from a copy', async ({ page, table }) => {
  const root = path.join(import.meta.dirname, '../..');
  for (const folder of ['campaigns', 'characters', 'stories']) fs.cpSync(path.join(root, folder), path.join(table.base, folder), { recursive: true });
  await page.goto(table.url);
  await page.getByRole('button', { name: 'Open The Great Food Quest' }).click();
  await expect(page.getByRole('button', { name: 'Send' })).toBeEnabled();
  for (const name of ['Red Paw', 'Bushy Beard', 'Sand Storm']) await expect(page.locator('#party')).toContainText(name);
  await page.getByRole('link', { name: 'Back to home' }).click();
  await page.getByRole('button', { name: "Open Testy's Secret Mission" }).click();
  await expect(page.locator('#party .hero-name')).toHaveText(['Testy McScratching']);
  await expect(page.locator('#log')).toContainText('What do you do?');
});

test('US-026: two campaigns share a world, and the DM of each hears about the other', async ({ page, table }) => {
  table.createCampaign();
  second(table, 'Round two');
  await sitDown(page, table);
  table.script([{ tool: ['scene', { ...scene2(), news: 'Pip fell in the toffee river' }] }, '[Narrator] Splat.']);
  await say(page, 'I jump');
  await expect(page.locator('#log')).toContainText('Splat.');
  await expect(page.locator('body')).not.toContainText('Pip fell in the toffee river');
  await page.getByRole('link', { name: 'Back to home' }).click();
  await page.getByRole('button', { name: 'Open Round two' }).click();
  await expect(page.getByRole('button', { name: 'Send' })).toBeEnabled();
  const { briefing } = table.heard().filter((h) => h.briefing).at(-1);
  expect(briefing).toContain('You are running "Round two"');
  expect(briefing).toContain('Pip fell in the toffee river');
  await expect(page.getByRole('heading', { name: 'Smoke on the hill' })).toBeVisible(); // their own place in the story
});

test('US-027: a request lost on the Wi-Fi does not freeze any screen', async ({ page, table }) => {
  table.createCampaign();
  await sitDown(page, table);
  const other = await page.context().newPage();
  await other.goto(`${table.url}/table`);
  // The next request for each goes missing: no answer and no error.
  let lost = 0;
  const lose = async (where, url) => where.route(url, () => { lost += 1; }, { times: 1 });
  await lose(page, '**/api/state');
  await lose(page, '**/api/chat?*');
  await lose(other, '**/api/table');
  await expect.poll(() => lost).toBe(3);
  const again = (where, part) => where.waitForResponse((r) => r.url().includes(part), { timeout: 12_000 });
  await Promise.all([again(page, '/api/state'), again(page, '/api/chat'), again(other, '/api/table')]);
  await expect(page.locator('#offline')).toBeHidden();
});

test('US-006: a quiet moment goes in front, so a sleepy speaker does not miss the first words', async ({ page, table }) => {
  table.createCampaign();
  await page.addInitScript(() => {
    window.played = [];
    const make = URL.createObjectURL;
    URL.createObjectURL = (blob) => { window.played.push(blob); return make.call(URL, blob); };
  });
  await sitDown(page, table);
  const scene = page.getByRole('button', { name: 'Read the whole scene aloud' });
  await scene.click();
  await expect.poll(() => page.evaluate(() => window.played.length), { timeout: 8000 }).toBe(3);
  const sounds = await page.evaluate(() => Promise.all(window.played.map(async (blob) => {
    const data = await blob.arrayBuffer();
    const view = new DataView(data);
    let loudest = 0;
    for (let at = 44; at < data.byteLength; at += 2) loudest = Math.max(loudest, Math.abs(view.getInt16(at, true)));
    const { duration } = await new AudioContext().decodeAudioData(data.slice(0));
    return { duration, loudest, sizes: view.getUint32(40, true) === data.byteLength - 44 && view.getUint32(4, true) === data.byteLength - 8 };
  })));
  // The stand-in voice makes one second of sound. Only the first needs the speaker woken.
  expect(sounds[0].duration).toBeCloseTo(2.2, 1);
  for (const s of sounds.slice(1)) expect(s.duration).toBeCloseTo(1, 1);
  for (const s of sounds) { expect(s.sizes).toBe(true); expect(s.loudest).toBeLessThan(10); }
});

test('US-006: the narrator says who is about to talk', async ({ page, table }) => {
  table.createCampaign();
  const turn = ['[Narrator] Two cats block the path.', '[Burr] Who goes there?', '[Thorn] Maybe nobody.', '[Thorn] I hope so.', '[Burr] GHOST!',
    '[Narrator] Old Tam shuffles up and says:', '[Old Tam] Evening all.', '[Narrator] Then Burr whispers.', '[Burr] Run.', '[Narrator] You asked a cat called Thorn.', '[Thorn] Right.'].join('\n');
  table.script(['[Narrator] Hello.'], [turn]);
  await sitDown(page, table);
  await say(page, 'Pip waves');
  const bubble = page.locator('.bubble.dm').last();
  await expect(bubble).toContainText('Right.');
  await expect(bubble, 'only said, never written').not.toContainText('asks');
  await bubble.locator('.speak').click();
  await expect.poll(() => table.spoken().at(-1)?.text, { timeout: 25_000 }).toBe('Right.');
  const { characters } = await table.state();
  const who = (voice) => characters.find((c) => c.voice === voice).name;
  expect(table.spoken().map((s) => `${who(s.voice)}| ${s.text}`)).toEqual([
    'Narrator| Two cats block the path.', 'Narrator| Burr asks:', 'Burr| Who goes there?', 'Narrator| Thorn replies:', 'Thorn| Maybe nobody.', 'Thorn| I hope so.',
    'Narrator| Burr shouts:', 'Burr| GHOST!', 'Narrator| Old Tam shuffles up and says:', 'Old Tam| Evening all.', 'Narrator| Then Burr whispers.', 'Burr| Run.',
    'Narrator| You asked a cat called Thorn.', 'Narrator| Thorn says:', 'Thorn| Right.',
  ]);
});

test('US-010: a jigsaw is mixed up on screen, and prints whole with smooth lines along the same pieces', async ({ page, table }) => {
  table.createCampaign();
  publish(table, 'puzzle', 'picture', jigsaw());
  await page.goto(`${table.url}/play`);
  await page.getByRole('button', { name: 'Puzzles' }).click();
  const mixed = page.locator('.jigsaw.mixed');
  const whole = page.locator('.jigsaw.whole');
  await expect(mixed).toBeVisible();
  await expect(whole).toBeHidden();
  await page.emulateMedia({ media: 'print' });
  await expect(mixed).toBeHidden();
  await expect(whole).toBeVisible();
  await expect(whole.locator('image')).toHaveCount(1);
  const found = await page.evaluate(() => {
    const [cols, big] = [4, 1000];
    const path = (d) => { const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', d.replace(/-?\d*\.?\d+(e-?\d+)?/g, (v) => v * big)); return p; };
    const walk = (p) => { const all = []; for (let at = 0; at <= p.getTotalLength(); at += 10) all.push(p.getPointAtLength(at)); return all; };
    // One line for each join: 1 across and 3 down.
    const lines = document.querySelector('.whole path').getAttribute('d').split(/(?=M)/).slice(1).map((d) => walk(path(d)));
    let sharpest = 0;
    for (const line of lines) for (let i = 2; i < line.length; i++) {
      const turn = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);
      sharpest = Math.max(sharpest, Math.abs(turn(line[i - 1], line[i]) - turn(line[i - 2], line[i - 1])));
    }
    // Every point round a piece is on a cutting line or the edge of the picture.
    const cuts = lines.flat();
    let furthest = 0;
    for (const g of document.querySelectorAll('.piece')) {
      const n = Number(g.dataset.piece);
      for (const { x, y } of walk(path(g.querySelector(':scope > path').getAttribute('d')))) {
        const [X, Y] = [x + (n % cols) * big, y + Math.floor(n / cols) * big];
        const edge = Math.min(X, Y, 4 * big - X, 2 * big - Y);
        furthest = Math.max(furthest, Math.min(edge, ...cuts.map((c) => Math.hypot(c.x - X, c.y - Y))));
      }
    }
    return { lines: lines.length, degreesEachStep: (sharpest * 180) / Math.PI, furthest };
  });
  expect(found.lines).toBe(4);
  expect(found.degreesEachStep, 'no corners').toBeLessThan(5);
  expect(found.furthest, 'thousandths of a piece').toBeLessThan(15);
});
