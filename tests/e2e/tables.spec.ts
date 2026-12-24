import { expect, test, type Page } from '@playwright/test';
import { box, canvas, expectOnBoard, newBoard, undo } from './helpers';

/** Rows, columns and milestones: added, deleted and renamed after the table or the timeline is on the board. */

/** Runs a command by its name, the way people search for one. */
async function run(page: Page, name: string): Promise<void> {
  await canvas(page).focus();
  await page.keyboard.press('ControlOrMeta+k');
  await page.getByRole('combobox').fill(name);
  await expect(page.getByRole('option', { name }).first()).toBeVisible();
  await page.keyboard.press('Enter');
}

/** A table of three rows and four columns, with its header typed cell by cell. */
async function newTable(page: Page, header: string[]): Promise<void> {
  await run(page, 'جدول');
  await page.getByRole('button', { name: 'جدول من 3 × 4: الصفوف ثم الأعمدة' }).click();
  await canvas(page).press('Enter');
  for (const word of header) {
    await page.keyboard.type(word);
    await page.keyboard.press('Tab');
  }
  await page.keyboard.press('Control+Enter');
}

/** Positions are counted from the middle of the paper, like everywhere in these tests. */
async function rightClick(page: Page, [x, y]: [number, number]): Promise<void> {
  const paper = (await canvas(page).boundingBox())!;
  await page.mouse.click(paper.x + paper.width / 2 + x, paper.y + paper.height / 2 + y, { button: 'right' });
}

const cell = (page: Page) => page.getByRole('textbox', { name: 'نص الخلية' });
const where = (page: Page, text: string) => page.getByRole('group', { name: 'الخلية' }).getByText(text, { exact: true });

test('a column is added beside the cell under the pointer, on the side that is read first', async ({ page }) => {
  await newBoard(page);
  await newTable(page, ['المهمة', 'المسؤول', 'الموعد', 'ملاحظة']);
  // The first column of an Arabic table is on the right.
  await rightClick(page, [240, 0]);
  await page.getByRole('menuitem', { name: 'العمود 1' }).click();
  await page.getByRole('menuitem', { name: 'إضافة عمود قبله' }).click();
  await expect(where(page, 'الصف 2، العمود 1')).toBeVisible();
  // It pushed the others to the left, so what was the first column is now the second.
  await rightClick(page, [80, -46]);
  await page.getByRole('menuitem', { name: 'تعديل النص' }).click();
  await expect(cell(page)).toHaveValue('المهمة');
  await page.keyboard.press('Escape');
  await undo(page).click();

  await page.getByRole('radiogroup', { name: /لغة/ }).getByText('English').click();
  await rightClick(page, [240, 0]);
  await page.getByRole('menuitem', { name: 'العمود 4' }).click();
  await page.getByRole('menuitem', { name: 'إضافة عمود بعده' }).click();
  await rightClick(page, [240, -46]);
  await page.getByRole('menuitem', { name: 'تعديل النص' }).click();
  // Nobody typed the English word yet, so the Arabic one waits in its place.
  await expect(cell(page)).toHaveAttribute('placeholder', 'ملاحظة');
});

test('the style panel adds and deletes rows, and one undo takes back one of them', async ({ page }) => {
  await newBoard(page);
  await newTable(page, ['المهمة', 'المسؤول', 'الموعد', 'ملاحظة']);
  await rightClick(page, [80, 0]);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'إضافة صف تحته' }).click();
  await expect(where(page, 'الصف 3، العمود 2')).toBeVisible();
  await canvas(page).press('Enter');
  await expect(cell(page)).toHaveValue('');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'حذف الصف' }).click();
  await page.getByRole('button', { name: 'حذف الصف' }).click();
  await page.getByRole('button', { name: 'حذف الصف' }).click();
  await expect(page.getByRole('button', { name: 'حذف الصف' })).toBeDisabled();
  for (let i = 0; i < 3; i++) await undo(page).click();
  await expectOnBoard(page, 'المهمة');
});

test('a milestone is added, named, coloured and deleted', async ({ page }) => {
  await newBoard(page);
  await run(page, 'إدراج');
  await page.getByRole('button', { name: 'خط زمني' }).click();
  const part = page.getByRole('group', { name: 'المحطة' });
  await part.getByRole('button', { name: 'إضافة محطة بعدها' }).click();
  await page.keyboard.type('تسليم أول نسخة');
  await page.keyboard.press('Control+Enter');
  await expect(part.getByText('تسليم أول نسخة')).toBeVisible();
  const done = part.getByRole('button', { name: 'مُنجَز' });
  await done.click();
  await expect(done).toHaveAttribute('aria-pressed', 'true');
  await expectOnBoard(page, 'تسليم أول نسخة');
  await part.getByRole('button', { name: 'حذف المحطة' }).click();
  await expect(part.getByText('تسليم أول نسخة')).toBeHidden();
  await undo(page).click();
  await expectOnBoard(page, 'تسليم أول نسخة');
});

test('a phone has the way back to the whole board beside undo', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await newBoard(page);
  await box(page, [0, 0], 'هنا');
  const paper = (await canvas(page).boundingBox())!;
  const middle = { x: paper.x + paper.width / 2, y: paper.y + paper.height / 2 };
  const isEmpty = () =>
    page.evaluate(() => {
      const sheet = document.querySelector('canvas')!;
      const [w, h] = [sheet.width, sheet.height];
      const data = sheet.getContext('2d')!.getImageData(w * 0.1, h * 0.25, w * 0.8, h * 0.4).data;
      // Dots of the paper are light, strokes of the box are dark.
      for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 200 && data[i] + data[i + 1] + data[i + 2] < 200) return false;
      return true;
    });
  await page.mouse.move(middle.x, middle.y);
  await page.mouse.wheel(0, 4000);
  await expect.poll(isEmpty).toBe(true);
  await page.getByRole('button', { name: 'عرض اللوحة كلها' }).click();
  await expect.poll(isEmpty).toBe(false);
});
