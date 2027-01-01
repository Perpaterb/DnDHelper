import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'test/e2e',
  timeout: 30_000,
  fullyParallel: true, // every test has its own server and campaigns folder
  workers: 4,
  forbidOnly: true,
  use: { channel: 'chrome', viewport: { width: 1280, height: 900 }, screenshot: 'only-on-failure' },
});
