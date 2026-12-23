import { expect, type Locator, type Page } from '@playwright/test';

/** What the browser tests share: people, boards and strokes. */

export const canvas = (page: Page): Locator => page.getByLabel('لوحة الرسم');
export const tool = (page: Page, name: string | RegExp): Locator => page.getByRole('toolbar', { name: 'الأدوات' }).getByRole('button', { name });
export const undo = (page: Page): Locator => page.getByRole('button', { name: /^تراجع/ });

let people = 0;
export const newPerson = () => ({
  name: 'سلمى',
  email: `test-${Date.now().toString(36)}-${process.pid}-${++people}@example.com`,
  password: `ورقة-وقلم-${Math.random().toString(36).slice(2, 10)}`,
});
export type Person = ReturnType<typeof newPerson>;

export async function signUp(page: Page, person: Person): Promise<void> {
  await page.goto('/login?mode=up');
  await page.getByLabel('الاسم').fill(person.name);
  await page.getByLabel('البريد الإلكتروني').fill(person.email);
  await page.getByLabel('كلمة المرور', { exact: true }).fill(person.password);
  await page.getByRole('button', { name: 'إنشاء الحساب' }).click();
  await page.waitForURL('**/boards');
}

/** Removes the account and everything in it. */
export async function deleteAccount(page: Page): Promise<void> {
  await page.goto('/account');
  await page.getByRole('button', { name: 'حذف الحساب' }).click();
  await page.getByRole('textbox', { name: /حذف حسابي/ }).fill('حذف حسابي');
  await page.getByRole('button', { name: 'حذف الحساب نهائيًا' }).click();
  await expect(page.getByRole('heading', { name: 'حُذف حسابك' })).toBeVisible();
}

export async function newBoard(page: Page, query = ''): Promise<string> {
  await page.goto(`/new${query}`);
  await page.waitForURL('**/d/*');
  await expect(canvas(page)).toBeVisible();
  return page.url();
}

/** Draws with the current tool, positions counted from the middle of the paper. */
export async function drag(page: Page, from: [number, number], to: [number, number]): Promise<void> {
  const box = (await canvas(page).boundingBox())!;
  const at = ([x, y]: [number, number]) => [box.x + box.width / 2 + x, box.y + box.height / 2 + y] as const;
  await page.mouse.move(...at(from));
  await page.mouse.down();
  await page.mouse.move(...at([(from[0] + to[0]) / 2, (from[1] + to[1]) / 2]), { steps: 4 });
  await page.mouse.move(...at(to), { steps: 4 });
  await page.mouse.up();
}

/** A box with a title, typed the way people do it. */
export async function box(page: Page, at: [number, number], title: string): Promise<void> {
  await canvas(page).press('r');
  await drag(page, [at[0] - 90, at[1] - 50], [at[0] + 90, at[1] + 50]);
  await page.keyboard.press('Enter');
  await page.keyboard.type(title);
  await page.keyboard.press('Control+Enter');
}

/** Finds a text on the board with the search panel, as the canvas itself has no text to look for. */
export async function expectOnBoard(page: Page, text: string): Promise<void> {
  await canvas(page).focus();
  await page.keyboard.press('ControlOrMeta+f');
  await page.getByRole('searchbox', { name: 'ابحث عن كلمة' }).fill(text);
  await expect(page.getByText(/^1 من \d+$/)).toBeVisible({ timeout: 25_000 });
  await page.keyboard.press('Escape');
  await expect(page.getByRole('searchbox')).toBeHidden();
}
