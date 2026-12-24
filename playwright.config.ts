import { defineConfig, devices } from '@playwright/test';

/**
 * Browser tests. They run against `npm run dev`, which is started when it is
 * not running yet, or against any other address in BASE_URL, such as a
 * production build started with `npm start`.
 */
const other = process.env.BASE_URL;
const baseURL = other ?? 'http://localhost:3100';
/** GitHub offers the recordings of a public repository to everybody, and they hold every file of a page. */
const givesFontAway = !baseURL.startsWith('http://localhost');

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  workers: 2,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL,
    locale: 'ar',
    trace: givesFontAway ? 'off' : 'retain-on-failure',
    screenshot: givesFontAway ? 'only-on-failure' : 'off',
  },
  projects: [
    {
      name: 'chrome',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1440, height: 900 },
        // The installed browser at a desk, the one that Playwright downloads on a server.
        channel: process.env.CI ? undefined : 'chrome',
      },
    },
  ],
  webServer: other
    ? undefined
    : { command: 'npm run dev', url: baseURL, reuseExistingServer: true, timeout: 120_000 },
});
