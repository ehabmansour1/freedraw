import { expect, test, type Browser, type Page } from '@playwright/test';
import { box, canvas, deleteAccount, drag, expectOnBoard, newBoard, newPerson, signUp } from './helpers';

/** Everything around an open board: links and their language, whose boards are, versions, and ways out without losing anything. */

const visitor = async (browser: Browser): Promise<Page> => (await browser.newContext()).newPage();
const zoom = (page: Page) => page.getByRole('button', { name: /^\d+\s*%$|التكبير|Zoom/ }).filter({ hasText: '%' });

async function openMenu(page: Page, item: RegExp): Promise<void> {
  await page.getByRole('button', { name: 'القائمة' }).click();
  await page.getByRole('menuitem', { name: item }).click();
}

/** Opens the board to others and returns the address of its link. */
async function share(page: Page, mode: 'يشاهد' | 'يعدّل'): Promise<string> {
  await page.getByRole('button', { name: 'مشاركة' }).click();
  await page.getByRole('dialog').getByText(mode, { exact: true }).click();
  return page.getByRole('textbox', { name: 'رابط اللوحة' }).inputValue();
}

async function draw(page: Page, x = 0): Promise<void> {
  await canvas(page).press('p');
  await drag(page, [x, 0], [x + 90, 60]);
}

test('a link opens the board in the language chosen for it', async ({ page, browser }) => {
  await signUp(page, newPerson());
  await newBoard(page, '?template=workflow');
  await share(page, 'يشاهد');
  await page.getByRole('dialog').getByText('بالإنجليزية', { exact: true }).click();
  const link = page.getByRole('textbox', { name: 'رابط اللوحة' });
  await expect(link).toHaveValue(/\/s\/[^?]+\?lang=en$/);
  const address = await link.inputValue();

  // Somebody new gets the buttons in that language too, and keeps the language they switch to.
  const guest = await visitor(browser);
  await guest.goto(address);
  await expect(guest.locator('html')).toHaveAttribute('lang', 'en');
  const english = guest.getByRole('radio', { name: 'English', exact: true });
  await expect(english).toBeChecked();
  await guest.getByRole('radio', { name: 'العربية', exact: true }).locator('..').click();
  await expect(english).not.toBeChecked();
  await guest.reload();
  await expect(guest.getByRole('radiogroup').filter({ has: english })).toBeVisible();
  await expect(english).not.toBeChecked();

  // Inside another page the whole drawing is in view, as it is without the language.
  const embed = address.replace('/s/', '/embed/');
  await guest.goto(embed);
  await expect(zoom(guest)).not.toHaveText(/100/);
  await expect(guest.getByRole('radio', { name: 'EN', exact: true })).toBeChecked();
  await guest.context().close();
  await deleteAccount(page);
});

test('signing in from a board takes that board along and asks about the others', async ({ page, browser }) => {
  const owner = await visitor(browser);
  const person = newPerson();
  await signUp(owner, person);

  const other = await newBoard(page);
  await draw(page);
  const mine = await newBoard(page);
  await draw(page);
  await page.getByRole('button', { name: 'مشاركة' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'تسجيل الدخول' }).click();
  await page.getByLabel('البريد الإلكتروني').fill(person.email);
  await page.getByLabel('كلمة المرور', { exact: true }).fill(person.password);
  await page.getByRole('dialog').getByRole('button', { name: 'تسجيل الدخول', exact: true }).click();
  await expect(page.getByRole('alertdialog', { name: 'هل هذه اللوحة لك؟' })).toBeVisible();
  await page.getByRole('button', { name: 'لا، اتركها هنا' }).click();

  // The dialog they had asked for is back, and works now.
  await expect(page.getByRole('dialog', { name: 'مشاركة اللوحة' }).getByText('يشاهد', { exact: true })).toBeVisible();
  const theirs = async () => {
    const answer = await owner.request.get('/api/drawings?view=all');
    return ((await answer.json()) as { items: { id: string }[] }).items.map(({ id }) => id);
  };
  expect(await theirs()).toEqual([mine.split('/').pop()]);
  // Nothing happened to the other one.
  await page.goto(other);
  await page.getByRole('button', { name: 'مشاركة' }).click();
  await page.getByRole('button', { name: 'نقلها إلى حسابي' }).click();
  await expect(page.getByRole('dialog').getByText('يشاهد', { exact: true })).toBeVisible();
  expect(await theirs()).toHaveLength(2);
  await deleteAccount(owner);
  await owner.context().close();
});

test('the owner throws a named version away', async ({ page }) => {
  await signUp(page, newPerson());
  await newBoard(page);
  await draw(page);
  await openMenu(page, /سجل النسخ/);
  const history = page.getByRole('dialog', { name: 'سجل النسخ' });
  const version = (name: string) => history.getByRole('listitem').filter({ hasText: name });
  for (const name of ['قبل الاجتماع', 'بعد الاجتماع']) {
    await history.getByRole('textbox').fill(name);
    await page.keyboard.press('Enter');
    await expect(version(name)).toBeVisible();
  }
  await version('بعد الاجتماع').getByRole('button', { name: 'حذف النسخة' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'حذف النسخة' }).click();
  await expect(version('بعد الاجتماع')).toBeHidden();
  await expect(version('قبل الاجتماع').getByRole('button').first()).toBeFocused();
  await page.keyboard.press('Escape');
  await deleteAccount(page);
});

test('a link that was stopped gives back what never arrived', async ({ page, browser }) => {
  await signUp(page, newPerson());
  await newBoard(page);
  await box(page, [0, 0], 'من صاحبة اللوحة');
  const address = await share(page, 'يعدّل');

  const guest = await visitor(browser);
  await guest.goto(address);
  await guest.getByRole('dialog').getByRole('textbox').fill('يوسف');
  await guest.keyboard.press('Enter');
  await expect(guest.getByRole('dialog')).toBeHidden();
  await guest.context().setOffline(true);
  await box(guest, [250, 0], 'رُسمت دون إنترنت');
  await guest.waitForTimeout(700);
  await guest.goto('about:blank');
  const stopped = page.waitForResponse((answer) => answer.url().endsWith('/share') && answer.ok());
  await page.getByRole('dialog').getByText('لا يفتحها', { exact: true }).click();
  await stopped;

  await guest.context().setOffline(false);
  await guest.goto(address);
  await guest.getByRole('button', { name: 'احفظ ما رسمته لوحةً جديدة' }).click();
  await guest.waitForURL('**/d/*');
  await expect(canvas(guest)).toBeVisible();
  await expectOnBoard(guest, 'رُسمت دون إنترنت');
  await expectOnBoard(guest, 'من صاحبة اللوحة');
  await guest.context().close();
  await deleteAccount(page);
});

test('a copy waits for the pictures', async ({ page, browser }) => {
  await signUp(page, newPerson());
  await newBoard(page);
  await canvas(page).focus();
  await page.evaluate(async () => {
    const paper = document.createElement('canvas');
    paper.width = paper.height = 40;
    paper.getContext('2d')!.fillRect(0, 0, 40, 40);
    const blob = await new Promise<Blob | null>((done) => paper.toBlob(done));
    const clipboardData = new DataTransfer();
    clipboardData.items.add(new File([blob!], 'a.png', { type: 'image/png' }));
    document.activeElement!.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }));
  });
  await page.waitForResponse((answer) => /\/files\//.test(answer.url()) && answer.ok());
  const address = await share(page, 'يشاهد');

  const guest = await visitor(browser);
  await guest.route('**/files/*', async (route) => {
    await new Promise((done) => setTimeout(done, 2000));
    await route.continue();
  });
  await guest.goto(address);
  await expect(canvas(guest)).toBeVisible();
  await openMenu(guest, /نسخة/);
  await guest.waitForURL('**/d/*');
  const id = guest.url().split('/').pop()!;
  const kept = await guest.evaluate(async (board) => {
    const db = await new Promise<IDBDatabase>((done) => {
      const opening = indexedDB.open('freedraw');
      opening.onsuccess = () => done(opening.result);
    });
    const keys = await new Promise<IDBValidKey[]>((done) => {
      const asked = db.transaction('files').objectStore('files').getAllKeys();
      asked.onsuccess = () => done(asked.result);
    });
    db.close();
    return keys.filter((key) => String(key).includes(board)).length;
  }, id);
  expect(kept).toBe(1);
  await guest.context().close();
  await deleteAccount(page);
});

test('a board that exists in the page only is not left without a question', async ({ page }) => {
  const address = await newBoard(page);
  await page.evaluate(() => {
    IDBObjectStore.prototype.put = () => {
      throw new DOMException('full', 'QuotaExceededError');
    };
  });
  await draw(page);
  await expect(page.getByRole('button', { name: 'تنزيل نسخة' })).toBeVisible();
  const home = page.getByRole('button', { name: 'لوحاتي' }).or(page.getByRole('link', { name: 'لوحاتي' })).first();
  await home.click();
  await page.getByRole('button', { name: 'ابقَ في اللوحة' }).click();
  expect(page.url()).toBe(address);
  await home.click();
  await page.getByRole('button', { name: 'غادر دون نسخة' }).click();
  await page.waitForURL('**/boards');
});
