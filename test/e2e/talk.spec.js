import { test as base, expect } from '@playwright/test';
import os from 'node:os';
import { Table } from '../helpers.js';

const test = base.extend({
  table: async ({}, use) => {
    const table = await new Table().start();
    await use(table);
    await table.close();
  },
});
// A pretend microphone that beeps. The laptop reaches the game by an address like this one, not localhost.
const address = Object.values(os.networkInterfaces()).flat().find((a) => a.family === 'IPv4' && !a.internal)?.address;
const PORT = 20000 + (process.pid % 20000);
const trusted = `http://${address}:${PORT}`;
test.use({ launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--unsafely-treat-insecure-origin-as-secure=${trusted}`] } });

test('US-028: talk, fix the words, then send', async ({ page, table }) => {
  await table.restart({ PORT: String(PORT) });
  table.createCampaign();
  await page.goto(`${trusted}/play`);
  const box = page.getByLabel('What do you do?');
  const talk = page.locator('#talk');
  await expect(page.getByRole('button', { name: 'Send' })).toBeEnabled();
  await box.fill('First,');
  const scene = page.getByRole('button', { name: 'Read the whole scene aloud' });
  await scene.click();
  const reading = page.locator('.title-line .speak').first();
  await expect(reading).toHaveAccessibleName('Stop reading');
  await talk.click();
  await expect(talk).toHaveText('⏹ Stop talking');
  await expect(reading, 'the narrator goes quiet').toHaveAccessibleName('Read the whole scene aloud');
  await page.waitForTimeout(1500);
  await talk.click();
  await expect(box).toHaveValue('First, Old Tam waves at the Goose.');
  await expect(talk).toHaveText('🎤 Talk');
  await expect(page.locator('#log .bubble.players'), 'not sent yet').toHaveCount(0);
  await box.fill('First, Old Tam waves at the duck.');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.locator('#log .bubble.players')).toContainText('First, Old Tam waves at the duck.');
  await expect(box).toHaveValue('');
});

test('US-028: a browser that has not been set up is told how', async ({ page, table }) => {
  table.createCampaign();
  const plain = table.url.replace('localhost', address);
  await page.goto(`${plain}/play`);
  await page.locator('#talk').click();
  await expect(page.locator('#say-note')).toContainText('chrome://flags/#unsafely-treat-insecure-origin-as-secure');
  await expect(page.locator('#say-note')).toContainText(plain);
  await expect(page.locator('#talk')).toHaveText('🎤 Talk');
});

test('US-029: the DM asks for other dice, and rolls for the goose', async ({ page, table }) => {
  table.createCampaign();
  table.script(['[Narrator] Hello.'], [
    '[Narrator] The goose lunges!',
    { tool: ['roll', { rolls: [{ who: 'Goose', die: 20, add: 2, why: 'to peck Pip' }] }] },
    { tool: ['ask_rolls', { rolls: [{ hero: 'pip', die: 6, why: 'for damage' }, { hero: 'pip', die: 6, why: 'for damage' }, { hero: 'luma', die: 100, why: 'for wild luck' }] }] },
    '[Narrator] Roll them!']);
  await page.goto(`${table.url}/play`);
  await expect(page.getByRole('button', { name: 'Send' })).toBeEnabled();
  await page.getByLabel('What do you do?').fill('Pip bonks the goose');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.locator('.game-line')).toContainText(/Goose rolled \d+ on a d20 plus 2 is \d+ to peck Pip/);
  const boxes = page.locator('[data-roll]');
  await expect(boxes).toHaveCount(3);
  await expect(page.getByRole('button', { name: 'Send' })).toBeEnabled();
  for (const [i, n] of ['6', '3', '87'].entries()) await boxes.nth(i).fill(n);
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.locator('#log .bubble.players').last()).toContainText('Pip rolled 6 on a d6, Pip rolled 3 on a d6, Luma rolled 87 on a d100');
});
