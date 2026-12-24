import { expect, test } from '@playwright/test';
import { Helper } from './ai-kit';
import { deleteAccount, newPerson, signUp } from './helpers';

/** What the person sees while an AI app works on a board. */

const SHOTS = process.env.SHOTS;

test.describe.configure({ mode: 'parallel' });

test('an AI app draws on the open board, is followed, and turns the slides @smoke', async ({ page, baseURL }) => {
  test.setTimeout(120_000);
  await signUp(page, newPerson());
  const ai = await Helper.connect(page, baseURL!);
  const { board } = await ai.call('create_board', { title: 'خطة العرض' });
  await page.goto(`/d/${board}`);
  const canvas = page.getByRole('application');
  await expect(canvas).toBeVisible();

  // A private board: it is only asked about again because the app is connected.
  await ai.call('draw', {
    board,
    items: ['البداية', 'الخطة', 'الختام'].map((title, i) => ({ type: 'frame', ref: `f${i}`, title, w: 800, h: 450 }))
      .flatMap((frame) => [frame, { type: 'shape', title: `نص ${frame.title}`, in: frame.ref }]),
  });
  const helper = page.getByRole('button', { name: /متابعة مساعد التجربة \(AI\)/ });
  await expect(helper).toBeVisible({ timeout: 15_000 });
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/board.jpg`, type: 'jpeg', quality: 70 });
  await helper.click();
  await expect(helper).toHaveAttribute('aria-pressed', 'true');

  // The picture is drawn on the server, which needs a canvas and the fonts there.
  const seen = await ai.raw('see_board', { board });
  expect(seen.content.find((part) => part.type === 'image')?.data?.length).toBeGreaterThan(10_000);

  // "Look here" brings whoever follows to the place, close enough to read it.
  const { slides } = await ai.call('turn_slide', { board });
  const zoom = page.getByRole('button', { name: /%/ }).first();
  const before = await zoom.textContent();
  await ai.call('show_board', { board, items: [slides[2].id] });
  await expect(zoom).not.toHaveText(before!, { timeout: 15_000 });
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/follow.jpg`, type: 'jpeg', quality: 70 });

  // A link that is ready to present, and slides that the app turns.
  const { link } = await ai.call('show_board', { board, as: 'presentation' });
  await page.goto(link);
  await page.getByRole('button', { name: 'ابدأ العرض' }).click();
  await expect(page).toHaveURL(new RegExp(`/d/${board}$`));
  await expect(page.getByRole('region', { name: 'البداية' })).toBeVisible();
  await ai.call('turn_slide', { board, to: 'next' });
  await expect(page.getByRole('region', { name: 'الخطة' })).toBeVisible({ timeout: 15_000 });
  await ai.call('turn_slide', { board, to: slides[2].id });
  await expect(page.getByRole('region', { name: 'الختام' })).toBeVisible({ timeout: 15_000 });
  if (SHOTS) await page.waitForTimeout(1500);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/slide.jpg`, type: 'jpeg', quality: 70 });
  await ai.call('turn_slide', { board, to: 'end' });
  await expect(page.getByRole('region', { name: 'الختام' })).toBeHidden({ timeout: 15_000 });

  // And one that is ready to be saved as a film.
  await page.goto((await ai.call('show_board', { board, as: 'video' })).link);
  await expect(page.getByRole('button', { name: 'احفظ كفيديو' })).toBeVisible();
  await deleteAccount(page);
});

test('a board is shown inside a chat @smoke', async ({ page, baseURL }) => {
  test.setTimeout(90_000);
  await signUp(page, newPerson());
  const ai = await Helper.connect(page, baseURL!);
  const { board } = await ai.call('create_board', { template: 'swot', language: 'ar' });
  const answer = await ai.raw('show_board', { board });
  const view = await ai.page('ui://freedraw/board.html');

  // A chat in small: a sealed frame without a site of its own, under the rules AI apps set for it.
  const policy = `default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src ${baseURL}; connect-src 'none'`;
  await page.route('http://localhost:4998/', (route) => route.fulfill({ contentType: 'text/html', body: '<body style="margin:20px;height:3000px"><iframe id="view" sandbox="allow-scripts" style="width:800px;border:0"></iframe></body>' }));
  // Chrome keeps a sealed frame away from this computer, where the site runs during the test. The answer, with its headers, is the real one.
  await page.route('**/fonts/**', async (route) => route.fulfill({ response: await route.fetch() }));
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('http://localhost:4998/');
  await page.evaluate(({ html, result }) => {
    const frame = document.querySelector('iframe')!;
    const log: unknown[] = ((window as unknown as { log: unknown[] }).log = []);
    addEventListener('message', ({ data, source }) => {
      log.push(data);
      const say = (m: object) => (source as Window).postMessage({ jsonrpc: '2.0', ...m }, '*');
      if (data.method === 'ui/initialize') say({ id: data.id, result: { protocolVersion: '2026-01-26', hostInfo: { name: 'chat', version: '1' }, hostCapabilities: {}, hostContext: { displayMode: 'inline', availableDisplayModes: ['inline', 'fullscreen'], locale: 'ar' } } });
      else if (data.method === 'ui/notifications/initialized') say({ method: 'ui/notifications/tool-result', params: result });
      else if (data.method === 'ui/notifications/size-changed') frame.style.height = `${data.params.height}px`;
      else if (data.id) say({ id: data.id, result: {} });
    });
    frame.srcdoc = html;
  }, { html: view.replace('<head>', `<head><meta http-equiv="Content-Security-Policy" content="${policy}">`), result: answer });

  const inside = page.frameLocator('#view');
  await expect(inside.locator('#draw-ar')).toBeVisible();
  await expect(inside.locator('#draw-en')).toBeHidden();
  await expect(inside.locator('#pct')).not.toHaveText('100%');
  // All of the board fits, below the bar.
  await expect.poll(async () => {
    const [drawn, frame] = [await inside.locator('#draw-ar').boundingBox(), await page.locator('#view').boundingBox()];
    return drawn!.y > frame!.y + 50 && drawn!.y + drawn!.height < frame!.y + frame!.height && drawn!.x > frame!.x;
  }).toBe(true);
  await inside.getByRole('button', { name: 'English' }).click();
  await expect(inside.locator('#draw-en')).toBeVisible();
  // Rolling the wheel over it moves the chat on.
  await page.mouse.move(400, 200);
  await page.mouse.wheel(0, 300);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(100);
  // And back, as a person does: not every Chrome scrolls the page around a sealed frame to a button in it.
  await page.mouse.wheel(0, -1000);
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/chat.jpg`, type: 'jpeg', quality: 80 });
  await inside.getByRole('button', { name: 'Open in freedraw' }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { log: { method?: string; params?: { url?: string } }[] }).log.find((m) => m.method === 'ui/open-link')?.params?.url)).toBe(`${baseURL}/d/${board}`);
  expect(errors).toEqual([]);
  await page.goto('/boards');
  await deleteAccount(page);
});
