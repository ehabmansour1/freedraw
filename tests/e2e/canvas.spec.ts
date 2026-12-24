import { expect, test, type Page } from '@playwright/test';
import { canvas, drag, expectOnBoard, newBoard, tool, undo } from './helpers';

/** How the canvas feels: what a press takes hold of, where a board opens, and where the focus goes. */

const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
const field = (page: Page) => canvas(page).locator('textarea');

test('a box is moved and written in from its empty middle', async ({ page }) => {
  await newBoard(page);
  await canvas(page).press('r');
  await drag(page, [-300, -150], [-60, 0]);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await drag(page, [-250, -40], [50, 60]);
  const paper = (await canvas(page).boundingBox())!;
  const at = [paper.x + paper.width / 2 + 50, paper.y + paper.height / 2 + 60] as const;
  await page.mouse.dblclick(...at);
  await page.keyboard.type('اعتماد');
  // A title stands in the middle of its box; a new text would begin where the mouse is.
  const words = (await field(page).boundingBox())!;
  const middle = words.x + words.width / 2 - paper.x - paper.width / 2;
  expect(Math.abs(middle - 120)).toBeLessThan(12);
  await page.keyboard.press('Control+Enter');
  await expectOnBoard(page, 'اعتماد');
});

test('the first words on an empty board appear where they are put', async ({ page }) => {
  await newBoard(page);
  await canvas(page).press('t');
  await page.mouse.click(1000, 650);
  await page.keyboard.type('بداية');
  await expect(page.getByRole('button', { name: /التكبير/ }).filter({ hasText: '%' })).toHaveText(/100/);
  const words = (await field(page).boundingBox())!;
  expect(words.x).toBeLessThan(1000);
  expect(words.x + words.width).toBeGreaterThan(990);
  expect(Math.abs(words.y + words.height / 2 - 650)).toBeLessThan(40);
});

test('letters typed right after opening the commands do not switch tools', async ({ page }) => {
  await newBoard(page);
  await canvas(page).focus();
  await page.keyboard.press('Control+k');
  await page.keyboard.type('rectangle', { delay: 90 });
  // Those that come before the field, which on a slow computer are a few, may not go to the tools instead.
  await expect(page.getByRole('dialog').getByRole('combobox')).toHaveValue(/gle$/);
  await page.keyboard.press('Escape');
  await expect(tool(page, /^تحديد/)).toHaveAttribute('aria-pressed', 'true');
});

test('words are underlined while they are typed, without losing any of them', async ({ page }) => {
  await newBoard(page);
  await canvas(page).press('t');
  await page.mouse.click(700, 400);
  await page.keyboard.type('اعتماد');
  await page.keyboard.press('Control+u');
  await expect(field(page)).toBeFocused();
  await page.keyboard.type(' الخطة');
  await expect(field(page)).toHaveValue('اعتماد الخطة');
  await page.keyboard.press('Control+Enter');
  await expect(page.getByRole('button', { name: /^خط تحت النص/ })).toHaveAttribute('aria-pressed', 'true');
  await expectOnBoard(page, 'اعتماد الخطة');
});

test('typing with the keyboard alone leads back to the board', async ({ page }) => {
  await newBoard(page);
  await canvas(page).focus();
  await page.keyboard.press('r');
  await page.keyboard.press('Enter');
  await page.keyboard.type('خطوة');
  await page.keyboard.press('Escape');
  await expect(field(page)).toBeHidden();
  await expect(canvas(page)).toBeFocused();
});

test('on a phone two fingers select nothing, and long words stay in view', async ({ browser }) => {
  const context = await browser.newContext(PHONE);
  const page = await context.newPage();
  await newBoard(page, '?template=kanban');
  const cdp = await context.newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', points: [number, number][]) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
  await touch('touchStart', [[250, 330]]);
  await touch('touchStart', [[250, 330], [320, 480]]);
  for (let i = 1; i < 6; i++) await touch('touchMove', [[250 - i * 6, 330 - i * 6], [320 + i * 6, 480 + i * 6]]);
  await touch('touchEnd', []);
  await page.keyboard.press('Delete');
  await expect(undo(page)).toBeDisabled();
  await page.touchscreen.tap(250, 330);
  await page.keyboard.press('Delete');
  await expect(undo(page)).toBeEnabled();

  await newBoard(page);
  await tool(page, /^نص/).tap();
  await page.touchscreen.tap(200, 300);
  await page.keyboard.type('هذه جملة طويلة نكتبها على الهاتف حتى نرى آخرها دائمًا');
  // Arabic grows to the left, so that is where the next word will be.
  await expect.poll(async () => (await field(page).boundingBox())!.x).toBeGreaterThanOrEqual(0);
  await context.close();
});
