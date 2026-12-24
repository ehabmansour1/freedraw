import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { box, canvas, deleteAccount, expectOnBoard, newBoard, newPerson, signUp } from './helpers';

/* What happens to boards on slow lines and between pages. */

// Requests of a service worker cannot be slowed down from here.
test.use({ serviceWorkers: 'block' });

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Every answer of the sync route takes this much longer. Returns how many were asked for. */
async function slowDown(context: BrowserContext, ms: number): Promise<() => number> {
  let asked = 0;
  await context.route('**/api/drawings/*/sync', async (route) => {
    asked++;
    await wait(ms);
    // The page may have gone meanwhile.
    await route.continue().catch(() => undefined);
  });
  return () => asked;
}

async function withAccount(page: Page, work: () => Promise<void>): Promise<void> {
  await signUp(page, newPerson());
  try {
    await work();
  } finally {
    await page.unrouteAll({ behavior: 'ignoreErrors' });
    await deleteAccount(page);
  }
}

test('a board that is new to the device opens in two tabs at the same moment', async ({ page, browser }) => {
  await withAccount(page, async () => {
    const id = new URL(await newBoard(page, '?template=swot')).pathname.split('/').at(-1);
    await expect(page.getByRole('button', { name: 'محفوظة' })).toBeVisible();
    const answer = await page.request.post(`/api/drawings/${id}/share`, { data: { mode: 'view' }, headers: { origin: new URL(page.url()).origin } });
    const { item } = (await answer.json()) as { item: { shareToken: string } };

    const guest = await browser.newContext({ locale: 'ar', serviceWorkers: 'block' });
    const asked = await slowDown(guest, 300);
    const tabs = [await guest.newPage(), await guest.newPage()];
    await Promise.all(tabs.map((tab) => tab.goto(new URL(`/s/${item.shareToken}`, page.url()).href)));
    // A busy machine may take a while. What this is about never came to an end at all.
    for (const tab of tabs) await expect(canvas(tab)).toBeVisible({ timeout: 20_000 });
    // One to fetch it, and a first question of the tab that speaks for both.
    expect(asked()).toBeLessThan(6);
    await guest.close();
  });
});

test('a board made while the list is still on its way stays', async ({ page }) => {
  await withAccount(page, async () => {
    await page.route('**/api/drawings?view=*', async (route) => {
      const answer = await route.fetch();
      await wait(1500);
      await route.fulfill({ response: answer }).catch(() => undefined);
    });
    const late = page.waitForResponse('**/api/drawings?view=all');
    await page.goto('/boards');
    await page.getByRole('link', { name: 'لوحة جديدة' }).first().click();
    await page.waitForURL('**/d/*');
    await expect(canvas(page)).toBeVisible();
    await late;
    await box(page, [0, 0], 'بعد القائمة');
    await page.waitForTimeout(1000);
    await expect(page.getByText('حُذفت هذه اللوحة من مكان آخر')).toBeHidden();
    await page.reload();
    await expectOnBoard(page, 'بعد القائمة');
  });
});

test('what was drawn a moment ago has left the device when the page is left', async ({ page, browser }) => {
  await withAccount(page, async () => {
    const address = await newBoard(page);
    await box(page, [0, 0], 'آخر كلمة');
    await page.waitForTimeout(100);
    // Much sooner than a private board sends by itself.
    await page.goto('about:blank');
    const { cookies } = await page.context().storageState();
    const other = await browser.newContext({ locale: 'ar', serviceWorkers: 'block' });
    await other.addCookies(cookies);
    const device = await other.newPage();
    await device.goto(address);
    await expectOnBoard(device, 'آخر كلمة');
    await other.close();
  });
});
