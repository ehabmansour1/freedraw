import { expect, test, type BrowserContext, type Page } from '@playwright/test';

/*
 * The app itself without a connection. service-worker.spec.ts checks the worker alone.
 *
 * Meant for a production build:  BASE_URL=http://localhost:3000 npx playwright test offline
 * The live site is asked as well: its files once had other addresses than those
 * of a local build, and the worker found none of them.
 * It runs against `npm run dev` as well, with two crutches. Pages of the
 * development server do not start without its web socket, so there only the
 * requests are cut off. And each copy of such a page starts only once, so
 * renew() puts a new one into the cache before the same page is opened again.
 */

const OFFLINE = 'لا يوجد اتصال';
const heading = (page: Page) => page.getByRole('heading', { level: 1 });

/** Opens a page with the worker switched on and waits until everything is stored. */
async function ready(page: Page): Promise<{ dev: boolean }> {
  await page.addInitScript(() => localStorage.setItem('sw', 'on'));
  await page.goto('/privacy');
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 45_000 });
  return { dev: await page.evaluate(async () => (await (await fetch('/sw-build.js')).text()).includes('"dev"')) };
}

async function goOffline(page: Page, context: BrowserContext, dev: boolean) {
  if (dev) {
    await context.route('**/*', (route) => route.abort('internetdisconnected'));
    // Sent by the browser itself, where Playwright cannot stop it.
    await page.evaluate(async () => (await navigator.serviceWorker.ready).navigationPreload.disable());
  } else await context.setOffline(true);
  // The worker has to be cut off too, or the rest proves nothing.
  expect(await page.evaluate(() => fetch('/api/config').then(() => 'reached', () => 'cut'))).toBe('cut');
  await page.goto('/there-is-no-such-page');
  await expect(heading(page)).toHaveText(OFFLINE);
}

const board = (title: string) => ({
  name: `${title}.freedraw`,
  mimeType: 'application/json',
  buffer: Buffer.from(
    JSON.stringify({
      format: 'freedraw', v: 1, title, files: {},
      settings: { baseLang: 'ar', paper: 'dots', statusNames: {} },
      elements: [
        {
          type: 'text', id: 'hello', x: 0, y: 0, w: 200, h: 40, angle: 0, text: { ar: 'مرحبًا', en: '' }, fontSize: 28, font: 'hand', align: 'center',
          autoWidth: true, underline: false, stroke: '#1e1e1e', fill: '#ffffff', fillStyle: 'none', strokeWidth: 2, strokeStyle: 'solid', roughness: 1,
          opacity: 100, seed: 1, groups: [], frame: null, locked: false, link: null, z: 'a0', version: 1, nonce: 1, updated: 1, deleted: false,
        },
      ],
    }),
  ),
});

async function renew(page: Page, context: BrowserContext, dev: boolean, shell: string) {
  if (!dev) return;
  // Requests of the context itself are not cut off.
  const html = await (await context.request.get(shell)).text();
  await page.evaluate(
    async ([path, body]) => {
      const name = (await caches.keys()).find((key) => key.startsWith('app-'))!;
      await (await caches.open(name)).put(path, new Response(body, { headers: { 'content-type': 'text/html; charset=utf-8' } }));
    },
    [shell, html] as const,
  );
}

test('every page of the app opens without a connection @smoke', async ({ page, context }) => {
  const { dev } = await ready(page);
  await goOffline(page, context, dev);
  for (const path of ['/boards', '/open', '/login']) {
    await page.goto(path);
    await expect(heading(page)).toBeVisible();
    await expect(heading(page)).not.toHaveText(OFFLINE);
    // Not only shown: the page has started.
    await expect.poll(() => heading(page).evaluate((el) => Object.keys(el).some((key) => key.startsWith('__react')))).toBe(true);
    // In the same font as with a connection. The stand-in of next/font is Arial, which not every computer has.
    const faces = await page.evaluate(async () => {
      const names = getComputedStyle(document.body).fontFamily.split(',').filter((name) => !name.includes('Fallback'));
      return (await document.fonts.load(`16px ${names.join()}`, 'سبورة')).map((face) => face.status);
    });
    expect(faces).toContain('loaded');
  }
});

test('a board can be opened, changed, closed and found again without a connection', async ({ page, context }) => {
  const { dev } = await ready(page);
  await page.goto('/open');
  await page.locator('input[type=file]').setInputFiles(board('قبل الانقطاع'));
  await page.waitForURL('**/d/*');
  const address = page.url();
  await expect(heading(page)).toHaveText('قبل الانقطاع');

  await goOffline(page, context, dev);
  await page.goto(address);
  await expect(heading(page)).toHaveText('قبل الانقطاع');
  await heading(page).getByRole('button').click();
  await page.getByRole('textbox', { name: 'اسم اللوحة' }).fill('بعد الانقطاع');
  await page.keyboard.press('Enter');
  await expect(heading(page)).toHaveText('بعد الانقطاع');
  // Changes are written a moment after the last one.
  await page.waitForTimeout(1500);

  await page.goto('/boards');
  await renew(page, context, dev, '/draw');
  await page.getByRole('link', { name: 'بعد الانقطاع' }).click();
  await page.waitForURL(address);
  await expect(heading(page)).toHaveText('بعد الانقطاع');
  // What was drawn is there as well: only a board with something on it has something to delete.
  const undo = page.getByRole('button', { name: /^تراجع/ });
  await expect(undo).toBeDisabled();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('Delete');
  await expect(undo).toBeEnabled();
});

test('new boards and files open without a connection, with parts of the app nobody has used yet @smoke', async ({ page, context }) => {
  const { dev } = await ready(page);
  await goOffline(page, context, dev);
  await page.goto('/new');
  await page.waitForURL('**/d/*');
  const first = page.url();
  await expect(heading(page)).toBeVisible();

  await page.goto('/open');
  await page.locator('input[type=file]').setInputFiles(board('ملف من الجهاز'));
  await page.waitForURL('**/d/*');
  expect(page.url()).not.toBe(first);
  await expect(heading(page)).toHaveText('ملف من الجهاز');
});
