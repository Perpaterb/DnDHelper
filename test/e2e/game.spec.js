import { test as base, expect } from '@playwright/test';
import fs from 'node:fs';
import { Table, SECRET, scene2 } from '../helpers.js';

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
