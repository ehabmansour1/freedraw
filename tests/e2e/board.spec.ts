import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { box, canvas, deleteAccount, drag, expectOnBoard, newBoard, newPerson, signUp, tool, undo } from './helpers';

/*
 * The journeys everybody makes. Those marked @smoke also run against the live
 * site after every deployment, and clean up behind them:
 *
 *   BASE_URL=https://… npx playwright test --grep @smoke
 */

test.describe.configure({ mode: 'parallel' });

test('a guest draws, comes back later and finds everything', async ({ page }) => {
  const address = await newBoard(page);
  await box(page, [120, 0], 'الفكرة');
  await canvas(page).press('p');
  await drag(page, [-300, 60], [-120, 160]);
  await expect(page.getByRole('button', { name: 'على هذا الجهاز' })).toBeVisible();
  await page.waitForTimeout(1000);

  await page.goto(address);
  await expectOnBoard(page, 'الفكرة');
  await page.goto('/boards');
  await expect(page.locator(`a[href="${new URL(address).pathname}"]`).first()).toBeVisible();
});

test('the paper is white on a dark device until somebody chooses otherwise', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  const theme = page.locator('html');
  await page.goto('/');
  await expect(theme).toHaveAttribute('data-theme', 'light');
  const papers = page.getByRole('radiogroup', { name: 'الورق' });
  await expect(papers.getByRole('radio', { name: 'ورق أبيض' })).toBeChecked();
  await papers.locator('label', { has: page.getByRole('radio', { name: 'مثل الجهاز' }) }).click();
  await expect(theme).toHaveAttribute('data-theme', 'dark');
  await page.goto('/boards');
  await expect(theme).toHaveAttribute('data-theme', 'dark');
});

test('typing in a box shows the outline of the box and none around the text', async ({ page }) => {
  await newBoard(page);
  await canvas(page).press('r');
  await drag(page, [-120, -70], [120, 70]);
  await page.keyboard.press('Enter');
  const field = page.getByRole('textbox', { name: 'العنوان' });
  await expect(field).toBeFocused();
  await expect(field).toHaveCSS('outline-style', 'none');
});

test('one undo takes back a box together with its title', async ({ page }) => {
  await newBoard(page);
  await expect(undo(page)).toBeDisabled();
  await tool(page, /^مستطيل/).click();
  await drag(page, [-90, -50], [90, 50]);
  await expect(undo(page)).toBeEnabled();
  await undo(page).click();
  await expect(undo(page)).toBeDisabled();
});

test('a drawing made as a guest moves into a new account and opens on another device @smoke', async ({ page, browser }) => {
  const address = await newBoard(page);
  await box(page, [0, 0], 'قبل الحساب');
  await page.waitForTimeout(1000);
  const person = newPerson();
  await signUp(page, person);
  try {
    await page.goto(address);
    await expect(page.getByRole('button', { name: 'محفوظة' })).toBeVisible({ timeout: 25_000 });

    const other = await browser.newContext({ locale: 'ar' });
    const device = await other.newPage();
    await device.goto(new URL('/login', address).href);
    await device.getByLabel('البريد الإلكتروني').fill(person.email);
    await device.getByLabel('كلمة المرور', { exact: true }).fill(person.password);
    await device.getByRole('button', { name: 'تسجيل الدخول', exact: true }).click();
    await device.waitForURL('**/boards');
    await device.goto(address);
    await expectOnBoard(device, 'قبل الحساب');
    await other.close();
  } finally {
    await deleteAccount(page);
  }
});

test('two people draw on one board through a link, and a closed link stays closed @smoke', async ({ page, browser }) => {
  const person = newPerson();
  await signUp(page, person);
  try {
    await newBoard(page);
    await box(page, [160, 0], 'من صاحبة اللوحة');
    await page.getByRole('button', { name: 'مشاركة' }).click();
    const dialog = page.getByRole('dialog', { name: 'مشاركة اللوحة' });
    await dialog.getByText('يعدّل', { exact: true }).click();
    const link = await dialog.getByRole('textbox', { name: 'رابط اللوحة' }).inputValue();
    expect(link).toMatch(/\/s\/[\w-]{16,}$/);
    await page.keyboard.press('Escape');

    const guest = await (await browser.newContext({ locale: 'ar' })).newPage();
    await guest.goto(new URL(new URL(link).pathname, page.url()).href);
    await guest.getByRole('dialog').getByRole('textbox').fill('يوسف');
    await guest.keyboard.press('Enter');
    await expectOnBoard(guest, 'من صاحبة اللوحة');
    await box(guest, [-200, 120], 'من الضيف');
    await expectOnBoard(page, 'من الضيف');

    await page.getByRole('button', { name: 'مشاركة' }).click();
    await dialog.getByText('لا يفتحها', { exact: true }).click();
    await expect(dialog.getByText('اللوحة لك وحدك.')).toBeVisible();
    expect((await guest.goto(guest.url()))?.status()).toBe(404);
    await guest.context().close();
  } finally {
    await deleteAccount(page);
  }
});

test('an earlier version comes back, and so does what was drawn since', async ({ page }) => {
  await signUp(page, newPerson());
  await newBoard(page);
  await box(page, [160, 0], 'من قبل');
  const history = async () => {
    await page.getByRole('button', { name: 'القائمة' }).click();
    await page.getByRole('menuitem', { name: /سجل النسخ/ }).click();
    return page.getByRole('dialog', { name: 'سجل النسخ' });
  };
  let dialog = await history();
  await dialog.getByRole('textbox').fill('النسخة الأولى');
  await page.keyboard.press('Enter');
  await expect(page.getByText('حُفظت نسخة باسم').last()).toBeVisible();
  // The crash this test is for only came when no other message was on the screen.
  await page.getByRole('button', { name: 'إخفاء', exact: true }).click();
  // The focus went with the message, and the box behind the dialog is still selected.
  await page.keyboard.press('Delete');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expectOnBoard(page, 'من قبل');
  await box(page, [-200, 120], 'من بعد');

  dialog = await history();
  await dialog.getByRole('button', { name: /النسخة الأولى/ }).click();
  await dialog.getByRole('button', { name: 'العودة إلى هذه النسخة' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('عادت اللوحة إلى النسخة السابقة').last()).toBeVisible();
  await expectOnBoard(page, 'من قبل');
  await undo(page).first().click();
  await expectOnBoard(page, 'من بعد');
});

test('the whole board turns into English and back', async ({ page }) => {
  await newBoard(page, '?template=workflow');
  const languages = page.getByRole('radiogroup', { name: /لغة/ });
  await languages.getByText('English').click();
  await expectOnBoard(page, 'Rewriting');
  await languages.getByText('العربية').click();
  await expectOnBoard(page, 'إعادة الكتابة');
});

for (const [choice, ending, start] of [
  ['PNG', 'png', '\x89PNG'],
  ['SVG', 'svg', '<svg'],
  ['PDF', 'pdf', '%PDF'],
  ['صفحة تفاعلية', 'html', '<!DOCTYPE html>'],
  ['freedraw', 'freedraw', '{'],
] as const) {
  test(`downloads the board as ${choice}`, async ({ page }) => {
    await newBoard(page, '?template=swot');
    await canvas(page).press('ControlOrMeta+Shift+E');
    const dialog = page.getByRole('dialog', { name: /تصدير/ });
    await dialog.getByRole('radio', { name: new RegExp(choice) }).check({ force: true });
    const [file] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('button', { name: /^تنزيل/ }).first().click()]);
    expect(file.suggestedFilename()).toMatch(new RegExp(`\\.${ending}$`));
    const bytes = await readFile((await file.path())!);
    expect(bytes.subarray(0, 400).toString('latin1').toLowerCase()).toContain(start.toLowerCase());
    expect(bytes.length).toBeGreaterThan(3000);
  });
}
