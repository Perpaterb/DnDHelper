import { test as base, expect } from '@playwright/test';
import fs from 'node:fs';
import { Table, SECRET, jigsaw, map, scene2, tiles, wordSearch } from '../helpers.js';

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
