import { test as base, expect } from '@playwright/test';
import fs from 'node:fs';
import { Table, SECRET, code, forest, jigsaw, logic, map, scene2, tiles, wordSearch } from '../helpers.js';

const test = base.extend({
  table: async ({}, use) => {
    const table = await new Table().start();
    await use(table);
    await table.close();
  },
});
const pip = (page) => page.locator('[data-hero=pip]');
const shots = process.env.SHOTS;

test('US-001: a new campaign appears, and is still there after a restart', async ({ page, table }) => {
  await page.goto(table.url);
  await expect(page.getByText('No story yet')).toBeVisible();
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
  await page.goto(table.url);
  await page.getByRole('button', { name: 'Heroes' }).click();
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
  await page.goto(table.url);
  await expect(page.locator('blockquote')).toContainText('Old Tam');
  await expect(page.locator('.ideas li')).toHaveText(['Climb the hill', 'Ask Old Tam', 'or anything you can think of!']);
  await expect(page.locator('#scene')).not.toContainText(/\b(null|false|undefined)\b/);
  if (shots) await page.screenshot({ path: `${shots}/story.png`, fullPage: true });
  table.dm(['scene', '--force'], scene2());
  await expect(page.getByRole('heading', { name: 'The toffee river' })).toBeVisible();
  await page.getByLabel('Scene', { exact: true }).selectOption('1');
  await expect(page.getByText('The ground wobbles.')).toBeVisible();
  await page.getByRole('button', { name: 'Back to now' }).click();
  await expect(page.getByText('Pip slips and lands in toffee.')).toBeVisible();
});

test('US-004: type a turn, refresh, adjust hearts and items, send it once', async ({ page, table }) => {
  table.createCampaign();
  await page.goto(table.url);
  await pip(page).getByLabel('What did Pip do?').fill('Throws <b>jam</b> at the volcano');
  await pip(page).getByRole('button', { name: 'Add a dice roll' }).click();
  await expect(pip(page).getByLabel('Number on the dice')).toBeFocused();
  await pip(page).getByLabel('Number on the dice').fill('25');
  await pip(page).getByRole('button', { name: 'One heart less' }).click();
  await pip(page).getByRole('button', { name: 'Remove Jam sandwich' }).click();
  await pip(page).getByLabel('New item for Pip').fill('Shiny rock');
  await pip(page).getByLabel('New item for Pip').press('Enter');
  await page.reload();
  await expect(pip(page).getByLabel('What did Pip do?')).toHaveValue('Throws <b>jam</b> at the volcano');
  await expect(pip(page).locator('output')).toHaveText('9');
  await expect(pip(page)).toContainText('Shiny rock');

  await page.getByRole('button', { name: 'Send our turn' }).click();
  await expect(page.getByRole('alert')).toContainText('a d20 can only show 1 to 20');
  await pip(page).getByLabel('Number on the dice').fill('15');
  if (shots) await page.screenshot({ path: `${shots}/turn.png`, fullPage: true });
  await page.getByRole('button', { name: 'Send our turn' }).dblclick();
  await expect(page.getByRole('heading', { name: 'Turn sent!' })).toBeVisible();
  await expect(page.locator('.what-we-did')).toContainText('Throws <b>jam</b> at the volcano (rolled d20: 15)');
  expect(table.turns()).toEqual(['001.json']);
  const hero = (await table.state()).heroes[0];
  expect(hero.hearts).toBe(9);
  expect(hero.items).toEqual(['Rope', 'Shiny rock']);
});

test('US-005: the DM reads the turn and the story moves on', async ({ page, table }) => {
  table.createCampaign();
  await page.goto(table.url);
  await pip(page).getByLabel('What did Pip do?').fill('Slides down the hill');
  await page.getByRole('button', { name: 'Send our turn' }).click();
  await expect(page.getByText('Turn sent!')).toBeVisible();
  const status = JSON.parse(table.dm(['status']).out);
  expect(status.turn.heroes[0].did).toBe('Slides down the hill');
  const next = scene2();
  next.heroUpdates[0].hearts = -10;
  expect(table.dm(['scene'], next).ok).toBe(true);
  await expect(page.locator('.changes li')).toHaveText(['Pip lost 10 hearts', 'Pip got: Toffee boots', 'Pip no longer has: Rope']);
  await expect(pip(page).getByLabel('What did Pip do?')).toHaveValue('');
  await expect(pip(page).locator('output')).toHaveText('0');
  await page.getByRole('button', { name: 'Heroes' }).click();
  await expect(page.locator('.sheet').first()).toContainText('Knocked out!');
});

test('US-008: secrets never reach the browser', async ({ page, table }) => {
  table.createCampaign();
  const bodies = [];
  page.on('response', async (r) => { if (r.status() === 200) bodies.push(await r.text().catch(() => '')); });
  await page.goto(table.url);
  await expect(page.getByRole('heading', { name: 'Smoke on the hill' })).toBeVisible();
  expect(bodies.length).toBeGreaterThan(2);
  expect(bodies.join('\n')).not.toContain(SECRET);
});

test('US-004: fits a phone without sideways scrolling', async ({ page, table }) => {
  table.createCampaign();
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto(table.url);
  await expect(pip(page)).toBeVisible();
  if (shots) await page.screenshot({ path: `${shots}/phone.png`, fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

const pages = async (page) => (await page.pdf({ preferCSSPageSize: true })).toString('latin1').match(/\/Type\s*\/Page\b/g).length;
const publish = (table, kind, name, input) => {
  const r = table.dm([kind, name], input);
  expect(r.ok, r.err).toBe(true);
};

test('US-007: a map appears by itself and downloads as a PNG', async ({ page, table }) => {
  table.createCampaign();
  await page.goto(table.url);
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
  await page.goto(table.url);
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
  await page.goto(table.url);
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
  await page.goto(table.url);
  await page.getByRole('button', { name: 'Puzzles' }).click();
  await expect(page.locator('.piece')).toHaveCount(25);
  const pdf = (await page.pdf({ format: 'A4' })).toString('latin1');
  expect(pdf.match(/\/Type\s*\/Page\b/g)).toHaveLength(1);
  // A4 inside its 14 mm margins is just over 680 pixels wide, at 96 pixels to 25.4 mm.
  await page.setViewportSize({ width: 680, height: 1000 });
  await page.emulateMedia({ media: 'print' });
  const millimetres = await page.locator('.jigsaw').evaluate((svg) => (svg.getScreenCTM().a * 25.4) / 96);
  expect(millimetres).toBeGreaterThan(20);
});

test('US-011: the meter moves as food is typed in, and after a delivery', async ({ page, table }) => {
  table.createCampaign();
  await page.goto(table.url);
  const meter = page.locator('#meter');
  await expect(meter).toContainText('Food Stone: 0 of 5');
  await expect(meter).toContainText('No stink roll needed');
  for (const food of ['mouse', 'trout']) {
    await pip(page).getByLabel('New item for Pip').fill(food);
    await pip(page).getByRole('button', { name: 'Add food' }).click();
  }
  await expect(pip(page)).toContainText('Food: trout');
  await expect(meter).toContainText('Carrying 2');
  await expect(meter).toContainText('Stink: 2');
  await expect(meter).toContainText('You need more than 4');
  await pip(page).getByLabel('What did Pip do?').fill('Runs home with dinner');
  await page.getByRole('button', { name: 'Send our turn' }).click();
  await expect(page.getByText('Turn sent!')).toBeVisible();
  await expect(meter).toContainText('Stink: 2');
  expect(table.dm(['scene'], { ...scene2(), heroUpdates: [], deliverFood: ['pip'] }).ok).toBe(true);
  await expect(meter).toContainText('Food Stone: 2 of 5');
  await expect(meter).toContainText('Stink: 0');
  await expect(page.locator('.changes li')).toHaveText(['You put 2 pieces of food on the Food Stone']);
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
  await page.goto(table.url);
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

test('US-014: moving on the map does not interrupt someone typing their turn', async ({ page, table }) => {
  setUpForest(table);
  await page.goto(table.url);
  const box = pip(page).getByLabel('What did Pip do?');
  await box.click();
  await page.keyboard.type('Creeps al');
  const updated = page.waitForResponse(async (r) => r.url().endsWith('/api/state') && r.status() === 200);
  table.dm(['table', 'move', 'pip', 'H6']);
  await updated;
  await page.waitForTimeout(300);
  await expect(box).toBeFocused();
  await page.keyboard.type('ong');
  await expect(box).toHaveValue('Creeps along');
});

test('US-015: a cat loses a life, and the page says so', async ({ page, table }) => {
  table.createCats();
  await page.goto(table.url);
  await expect(pip(page)).toContainText('9 lives');
  for (let n = 0; n < 6; n++) await pip(page).getByRole('button', { name: 'One heart less' }).click();
  await expect(pip(page).getByText('At zero, Pip loses a life')).toBeVisible();
  await pip(page).getByLabel('What did Pip do?').fill('Pokes a dragon');
  if (shots) await page.screenshot({ path: `${shots}/cat-turn.png`, fullPage: true });
  await page.getByRole('button', { name: 'Send our turn' }).click();
  await expect(page.locator('.lost-life')).toHaveText('Pip lost a life and popped up somewhere safe with full hearts. 8 lives left.');
  expect(table.dm(['scene'], { ...scene2(), heroUpdates: [{ id: 'luma', hearts: -6 }] }).ok).toBe(true);
  await expect(page.locator('.changes')).toContainText('Luma lost a life');
  await page.getByRole('button', { name: 'Heroes' }).click();
  await expect(page.locator('.sheet').first()).toContainText('8 lives');
  await expect(page.locator('.sheet').first()).toContainText('6 of 6 hearts');
  if (shots) await page.screenshot({ path: `${shots}/cat-sheets.png`, fullPage: true });
  expect(await pages(page)).toBe(3);
});

test('US-016: a nap from the turn form, and yawning when there is none', async ({ page, table }) => {
  table.createCats();
  for (let n = 0; n < 3; n++) table.dm(['scene', '--force'], { ...scene2(), heroUpdates: [] });
  await page.goto(table.url);
  await expect(pip(page)).toContainText('Yawning! The DM takes 2 off every roll');
  await pip(page).getByLabel('Take a cat nap').check();
  await page.reload();
  await expect(pip(page).getByLabel('Take a cat nap')).toBeChecked();
  await page.getByRole('button', { name: 'Send our turn' }).click();
  await expect(page.locator('.what-we-did')).toContainText('Took a cat nap.');
  await page.getByRole('button', { name: 'Heroes' }).click();
  await expect(page.locator('.sheet').first()).toContainText('Wide awake');
});

test('US-016: sitting in a box fills the hearts, even ones already typed in, without interrupting', async ({ page, table, context }) => {
  setUpForest(table, 'createCats');
  expect(table.dm(['table', 'box', 'F2']).ok).toBe(true);
  await page.goto(table.url);
  for (let n = 0; n < 4; n++) await pip(page).getByRole('button', { name: 'One heart less' }).click();
  await expect(pip(page).locator('output')).toHaveText('2');
  await pip(page).getByLabel('New item for Pip').fill('Half a th');
  await pip(page).getByLabel('What did Pip do?').pressSequentially('I see a b');
  const board = await context.newPage();
  await board.goto(`${table.url}/table`);
  await expect(board.locator('.floor.box')).toHaveCount(1);
  if (shots) await board.screenshot({ path: `${shots}/box.png` });
  await cat(board, 'pip').click();
  await board.mouse.click(...await spot(board, 5, 1));
  await expect(board.locator('#say')).toHaveText('If I fits, I sits! Pip has full hearts again.');
  await expect(board.locator('.floor.squashed')).toHaveCount(1);
  await expect(pip(page).locator('output')).toHaveText('6');
  await expect(pip(page).getByLabel('What did Pip do?')).toBeFocused();
  await page.keyboard.type('ox');
  await expect(pip(page).getByLabel('What did Pip do?')).toHaveValue('I see a box');
  await expect(pip(page).getByLabel('New item for Pip')).toHaveValue('Half a th');
});

test('US-017: the secret code and the logic mystery each print on one A4 page', async ({ page, table }) => {
  table.createCampaign();
  publish(table, 'puzzle', 'paws', code());
  publish(table, 'puzzle', 'sardine', logic());
  await page.goto(table.url);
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
  await page.goto(table.url);
  const board = await context.newPage();
  await board.goto(`${table.url}/table`);
  await cat(board, 'pip').click();
  await board.mouse.click(...await spot(board, 4, 1));
  await expect(board.locator('#say')).toHaveText('Hack! Hack! HAIRBALL! Pip coughed one up!');
  await expect(board.locator('.floor.hairball')).toHaveAttribute('data-square', 'E2');
  if (shots) await board.screenshot({ path: `${shots}/hairball.png` });
  await expect(page.locator('.hairball')).toContainText('Pip coughed one up');
});
