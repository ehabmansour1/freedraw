import { existsSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { UI_FONT_FILES, UI_FONT_FOLDER } from '../../src/app/ui-font/files';
import { startFakeSite } from '../helpers/fake-site';
import { canvas, deleteAccount, drag, newBoard, newPerson, signUp, tool } from './helpers';

/** The pages around the board. */

const largeFonts = (page: Page) =>
  page.evaluate(() => performance.getEntriesByType('resource').map((entry) => entry.name).filter((name) => /\/fonts\/(?:playpen|amiri)/.test(name)));

/** What the service worker leaves for the page when another app or page shares something. */
const share = (page: Page, text: string) =>
  page.evaluate(async (words) => {
    const cache = await caches.open('shared');
    await cache.put('/shared', Response.json({ title: '', text: words, url: '', files: [] }));
  }, text);

/** A board of an account, with something on it that has reached the server. */
async function savedBoard(page: Page): Promise<void> {
  await newBoard(page);
  await tool(page, /^مستطيل/).click();
  const sent = page.waitForResponse((r) => r.request().method() !== 'GET' && /\/api\/drawings\//.test(r.url()) && r.ok());
  await drag(page, [-120, -60], [120, 60]);
  await sent;
}

test('is written in Thmanyah, which stays on this site @smoke', async ({ page, baseURL }) => {
  // A copy of the repository does not have the files. The live site has to.
  const here = baseURL!.startsWith('http://localhost');
  test.skip(here && !UI_FONT_FILES.every((name) => existsSync(`${UI_FONT_FOLDER}/${name}`)), 'The font is not on this computer.');
  const answers = new Map<string, string | undefined>();
  page.on('response', (r) => void (r.url().includes('.woff2') && answers.set(new URL(r.url()).pathname, r.headers()['access-control-allow-origin'])));
  await newBoard(page);
  const family = (selector: string) => page.locator(selector).first().evaluate((el) => getComputedStyle(el).fontFamily.toLowerCase());
  expect(await family('body')).toMatch(/^"?thmanyah/);
  expect(await family('button')).toMatch(/^"?thmanyah/);
  await expect.poll(() => page.evaluate(() => [...document.fonts].filter((f) => f.family === 'thmanyah' && f.status === 'loaded').length)).toBeGreaterThan(0);
  const own = [...answers].filter(([path]) => /thmanyah/.test(path));
  expect(own.length).toBeGreaterThan(0);
  for (const [path, allowed] of own) expect([path, allowed]).not.toEqual([path, '*']);
});

test('names the tab in the language that was chosen', async ({ page }) => {
  await page.goto('/privacy');
  await expect(page).toHaveTitle('الخصوصية · رسم حُر');
  await page.evaluate(() => localStorage.setItem('lang', 'en'));
  for (const [path, title] of [['/boards', 'My boards · freedraw'], ['/login', 'Sign in · freedraw'], ['/no-such-page', 'Page not found · freedraw']]) {
    await page.goto(path);
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page).toHaveTitle(title);
  }
});

test('asks before it makes a board of what another page sent', async ({ page }) => {
  await page.goto('/open');
  await share(page, 'كلام من صفحة أخرى');
  await page.goto('/open?shared');
  await expect(page.getByText('كلام من صفحة أخرى')).toBeVisible();
  await expect(page).toHaveURL(/\/open\?shared$/);
  await page.getByRole('button', { name: 'تجاهلها' }).click();
  await page.waitForURL('**/boards');
  await expect(page.getByText('ورقة بيضاء بانتظارك')).toBeVisible();

  await share(page, 'كلام أريده');
  await page.goto('/open?shared');
  await page.getByRole('button', { name: 'افتحها لوحةً جديدة' }).click();
  await page.waitForURL('**/d/*');
  await expect(canvas(page)).toBeVisible();
});

test('fetches the large fonts only for a page that shows them', async ({ page }) => {
  for (const path of ['/', '/boards']) {
    await page.goto(path);
    // The drawings are there, and with them their fonts.
    await expect.poll(() => page.evaluate(() => document.fonts.check("24px 'Aref Ruqaa'", 'أبجد'))).toBe(true);
    await page.waitForTimeout(1500);
    expect(await largeFonts(page)).toEqual([]);
  }
  await newBoard(page);
  await expect.poll(() => largeFonts(page)).not.toEqual([]);
});

test('advice comes after the boards first, and above them from the next visit on', async ({ page }) => {
  await newBoard(page, '?template=kanban');
  const order = () =>
    page.evaluate(() => {
      const [notice, board] = [document.querySelector('main aside'), document.querySelector('[data-board]')];
      return notice && board ? (notice.compareDocumentPosition(board) & Node.DOCUMENT_POSITION_FOLLOWING ? 'above' : 'after') : null;
    });
  await page.goto('/boards');
  await expect.poll(order).toBe('after');
  await page.goto('/boards');
  await expect.poll(order).toBe('above');
});

test('the share dialog starts at the answer that is chosen, and downloads name what they lack', async ({ page, browser }) => {
  await signUp(page, newPerson());
  await savedBoard(page);
  await page.getByRole('button', { name: /^مشاركة/ }).first().click();
  const dialog = page.getByRole('dialog');
  const view = dialog.getByRole('radio', { name: 'يشاهد' });
  await view.check({ force: true });
  await expect(dialog.getByRole('textbox').first()).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /^مشاركة/ }).first().click();
  await expect(view).toBeChecked();
  await expect(view).toBeFocused();

  // Another device of the same person, where the content of the board does not arrive.
  const other = await browser.newContext({ storageState: await page.context().storageState(), locale: 'ar' });
  const elsewhere = await other.newPage();
  await elsewhere.route(/\/api\/drawings\/[^/?]+/, (route) => route.abort());
  await elsewhere.goto('/account');
  await elsewhere.getByRole('button', { name: 'تنزيل كل اللوحات' }).click();
  await expect(elsewhere.getByText(/لم نستطع قراءة هذه اللوحات كاملة: .*لوحة بلا عنوان/).last()).toBeVisible();
  await other.close();
  await deleteAccount(page);
});

test('keeps the large fonts for later only where the line costs nothing', async ({ browser }) => {
  const site = await startFakeSite();
  site.live = true;
  const font = '/fonts/amiri-arabic-400-normal.woff2';
  const asked = () => site.requests.filter((path) => path.includes('/fonts/playpen') || path.includes('/fonts/amiri')).length;
  const visit = async (line: object) => {
    const context = await browser.newContext();
    await context.addInitScript((value) => Object.defineProperty(navigator, 'connection', { value }), line);
    const page = await context.newPage();
    await page.goto(`${site.url}/boards`);
    await page.waitForFunction(() => navigator.serviceWorker.controller);
    return page;
  };
  const dear = await visit({ type: 'cellular', effectiveType: '4g', saveData: false });
  await dear.waitForTimeout(800);
  expect(asked()).toBe(0);

  const free = await visit({ type: 'wifi', effectiveType: '4g', saveData: false });
  await expect.poll(asked).toBe(4);
  // From now on they are there without a connection.
  await expect.poll(() => free.evaluate(async (path) => Boolean(await caches.match(path)), font)).toBe(true);
  site.network = 'cut';
  expect(await free.evaluate(async (path) => (await fetch(path)).status, font)).toBe(200);
  await dear.context().close();
  await free.context().close();
  await site.close();
});
