import { expect, test as base, type Page } from '@playwright/test';
import { startFakeSite, type FakeSite } from '../helpers/fake-site';

/*
 * What public/sw.js promises, checked on a site that can be deployed again and
 * cut off at will. offline.spec.ts checks the app itself.
 */

const test = base.extend<{ site: FakeSite }>({
  site: async ({}, provide) => {
    const site = await startFakeSite();
    await provide(site);
    await site.close();
  },
});

/** Registers the worker and waits until it is in charge of the page. */
async function install(page: Page, site: FakeSite, path = '/boards') {
  await page.goto(site.url + path);
  await page.evaluate(async () => {
    const taken = new Promise((done) => navigator.serviceWorker.addEventListener('controllerchange', done, { once: true }));
    await navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' });
    if (!navigator.serviceWorker.controller) await taken;
  });
}

const shown = (page: Page) =>
  page.evaluate(() => ({ page: document.body.dataset.page, build: document.body.dataset.build }));

const text = (page: Page, path: string, headers?: Record<string, string>) =>
  page.evaluate(
    async ([url, more]) => {
      try {
        const answer = await fetch(url, { headers: more });
        return `${answer.status} ${await answer.text()}`;
      } catch {
        return 'failed';
      }
    },
    [path, headers] as const,
  );

/** Asks for the new version and waits until it has everything. */
const update = (page: Page) =>
  page.evaluate(async () => {
    const reg = (await navigator.serviceWorker.getRegistration())!;
    await reg.update();
    const worker = reg.installing ?? reg.waiting;
    if (!worker) return 'none';
    while (worker.state === 'installing') await new Promise((done) => worker.addEventListener('statechange', done, { once: true }));
    return worker.state;
  });

const activate = (page: Page) =>
  page.evaluate(async () => {
    const reg = (await navigator.serviceWorker.getRegistration())!;
    const taken = new Promise((done) => navigator.serviceWorker.addEventListener('controllerchange', done, { once: true }));
    reg.waiting!.postMessage({ type: 'activate' });
    await taken;
  });

test('opens every page of the app without a connection, with parts nobody has loaded yet', async ({ page, site }) => {
  await install(page, site);
  site.network = 'cut';
  for (const [path, name] of [['/boards?source=pwa', '/boards'], ['/new?template=map', '/new'], ['/d/abc', '/draw'], ['/login', '/login'], ['/open', '/open']]) {
    await page.goto(site.url + path);
    expect(await shown(page)).toEqual({ page: name, build: 'one' });
    expect(await page.evaluate(() => (self as unknown as { loaded: string[] }).loaded)).toContain('/_next/static/immutable/chunks/one-main.js');
  }
  expect(await text(page, '/_next/static/immutable/chunks/one-lazy.js')).toContain('200');
  expect(await text(page, '/_next/static/immutable/chunks/one-client.js')).toContain('200');
  expect(await text(page, '/fonts/hand.woff2')).toBe('200 bytes');
  // Page data fails at once, so the router opens the cached page instead.
  expect(await text(page, '/boards?_rsc=1', { rsc: '1' })).toBe('failed');
});

test('shows the offline page for pages it has never seen and the last copy of those it has', async ({ page, site }) => {
  await install(page, site);
  await page.goto(`${site.url}/s/token`);
  await page.goto(`${site.url}/`);
  site.network = 'cut';
  await page.goto(`${site.url}/s/token`);
  expect((await shown(page)).page).toBe('/s/token');
  await page.goto(`${site.url}/`);
  expect((await shown(page)).page).toBe('/');
  await page.goto(`${site.url}/s/other`);
  expect((await shown(page)).page).toBe('/offline');
  await page.goto(`${site.url}/account`);
  expect((await shown(page)).page).toBe('/offline');
});

test('prefers the network, but not for longer than three seconds and not when the server is broken', async ({ page, site }) => {
  await install(page, site);
  site.build = 'two';
  await page.goto(`${site.url}/boards`);
  expect((await shown(page)).build).toBe('two');

  site.network = 'broken';
  await page.goto(`${site.url}/boards`);
  expect((await shown(page)).build).toBe('one');

  site.network = 'stuck';
  let start = Date.now();
  await page.goto(`${site.url}/d/abc`);
  expect((await shown(page)).page).toBe('/draw');
  const first = Date.now() - start;
  expect(first).toBeGreaterThan(2500);
  expect(first).toBeLessThan(5000);

  // It has just failed, so the next page does not wait as long.
  start = Date.now();
  await page.goto(`${site.url}/boards`);
  expect(Date.now() - start).toBeLessThan(1500);
});

test('never stores redirects, errors or answers of the API', async ({ page, site }) => {
  await install(page, site);
  await page.goto(`${site.url}/moved`);
  expect(page.url()).toBe(`${site.url}/boards`);
  expect(await text(page, '/_next/static/immutable/chunks/one-gone.js?x')).toContain('200');
  site.missing.add('/_next/static/immutable/chunks/one-late.js');
  expect(await text(page, '/_next/static/immutable/chunks/one-late.js')).toContain('404');
  site.missing.clear();
  expect(await text(page, '/_next/static/immutable/chunks/one-late.js')).toContain('200');
  const first = await text(page, '/api/drawings');
  expect(await text(page, '/api/drawings')).not.toBe(first);

  const stored = await page.evaluate(async () => {
    const lists = await Promise.all((await caches.keys()).map(async (name) => (await caches.open(name)).keys()));
    return lists.flat().map((r) => new URL(r.url).pathname);
  });
  expect(stored).not.toContain('/moved');
  expect(stored).not.toContain('/api/drawings');
  expect(stored).not.toContain('/_next/static/immutable/chunks/ghost.js');
});

test('keeps pictures of boards, but not thumbnails that may change', async ({ page, site }) => {
  await install(page, site);
  for (const [path, kept] of [['/api/drawings/a/files/f1', true], ['/api/drawings/a/thumb?v=3', true], ['/api/drawings/a/thumb', false]] as const) {
    const first = await text(page, path);
    await expect(async () => expect((await text(page, path)) === first).toBe(kept)).toPass({ timeout: 3000 });
  }
});

test('a version is not used while anything of it is missing, and the next attempt goes on from there', async ({ page, site }) => {
  await install(page, site);
  for (const [build, name] of [['two', 'lazy'], ['three', 'client']]) {
    const file = `/_next/static/immutable/chunks/${build}-${name}.js`;
    site.build = build;
    // One request that fails, for a part that only a script names and for one that every page names.
    site.failing.add(file);
    expect(await update(page)).toBe('redundant');
    site.failing.clear();
    // Gone is only forgiven where a script mentions something.
    if (name === 'client') {
      site.missing.add(file);
      expect(await update(page)).toBe('redundant');
      site.missing.clear();
    }
    const asked = site.requests.length;
    expect(await update(page)).toBe('installed');
    expect(site.requests.slice(asked)).toContain(file);
    // Stored before it could name the part that failed.
    if (name === 'lazy') expect(site.requests.slice(asked)).not.toContain(`/_next/static/immutable/chunks/${build}-main.js`);
    await activate(page);
  }
});

test('a new version waits, keeps the files of the last one and drops older ones', async ({ page, context, site }) => {
  await install(page, site);
  expect(await update(page)).toBe('none');

  site.build = 'two';
  expect(await update(page)).toBe('installed');
  // Still the old version, complete, until the page says so.
  site.network = 'cut';
  await page.goto(`${site.url}/d/abc`);
  expect((await shown(page)).build).toBe('one');
  site.network = 'up';

  const old = await context.newPage();
  await old.goto(`${site.url}/offline`);
  await activate(page);
  site.network = 'cut';
  await page.goto(`${site.url}/d/abc`);
  expect((await shown(page)).build).toBe('two');
  // The server has only the files of "two", a tab of "one" may still want this.
  expect(await text(old, '/_next/static/immutable/chunks/one-lazy.js')).toContain('200');

  site.network = 'up';
  site.build = 'three';
  expect(await update(page)).toBe('installed');
  await activate(page);
  await expect(async () => {
    const names = await page.evaluate(() => caches.keys());
    expect(names.filter((name) => name.startsWith('app-')).sort()).toEqual(['app-three', 'app-two']);
  }).toPass();
});

test('a version that cannot be fetched completely is not used', async ({ page, site }) => {
  await install(page, site);
  site.build = 'two';
  site.missing.add('/login');
  expect(await update(page)).toBe('redundant');
  site.network = 'cut';
  await page.goto(`${site.url}/boards`);
  expect((await shown(page)).build).toBe('one');

  site.network = 'up';
  site.missing.clear();
  expect(await update(page)).toBe('installed');
});

test('takes what another app shares and opens it', async ({ page, site }) => {
  await install(page, site);
  await page.evaluate(() => {
    const form = document.createElement('form');
    form.method = 'post';
    form.action = '/share-target';
    form.enctype = 'multipart/form-data';
    const words = document.createElement('input');
    words.name = 'text';
    words.value = 'فكرة';
    const picture = document.createElement('input');
    picture.type = 'file';
    picture.name = 'files';
    const files = new DataTransfer();
    files.items.add(new File(['png'], 'صورة.png', { type: 'image/png' }));
    picture.files = files.files;
    form.append(words, picture);
    document.body.append(form);
    form.submit();
  });
  await page.waitForURL('**/open?shared');
  const shared = await page.evaluate(async () => {
    const cache = await caches.open('shared');
    const picture = (await cache.match('/shared/0'))!;
    return { note: await (await cache.match('/shared'))!.json(), type: picture.headers.get('content-type'), body: await picture.text() };
  });
  expect(shared).toEqual({ note: { title: '', text: 'فكرة', url: '', files: ['صورة.png'] }, type: 'image/png', body: 'png' });
  expect(site.requests).not.toContain('/share-target');
});

/* ------------------------------------------------ src/pwa/worker.ts in the page */

interface Live {
  pwa: typeof import('../../src/pwa/worker');
}

const waiting = (page: Page) => page.evaluate(() => (window as unknown as Live).pwa.updateStore.get());
const active = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<string>((done) => {
        const { port1, port2 } = new MessageChannel();
        port1.onmessage = (e) => done(e.data);
        navigator.serviceWorker.controller?.postMessage({ type: 'build' }, [port2]);
        setTimeout(() => done('none'), 1000);
      }),
  );

test('a page that is new already lets the new version in without a word', async ({ page, site }) => {
  site.live = true;
  await page.goto(`${site.url}/boards`);
  await expect.poll(() => active(page)).toBe('one');
  site.build = 'two';
  let loads = 0;
  page.on('load', () => loads++);
  await page.goto(`${site.url}/boards`);
  await expect.poll(() => active(page)).toBe('two');
  expect(await waiting(page)).toBe(false);
  expect(loads).toBe(1);
});

test('an older page asks first, saves, and reloads once; other tabs are only told', async ({ page, context, site }) => {
  site.live = true;
  await page.goto(`${site.url}/d/abc`);
  await expect.poll(() => active(page)).toBe('one');
  const other = await context.newPage();
  await other.goto(`${site.url}/d/xyz`);
  await expect.poll(() => active(other)).toBe('one');

  // The site is unreachable, so the page comes from the cache, and then it is back with a new version.
  site.network = 'cut';
  await page.goto(`${site.url}/d/abc`);
  site.build = 'two';
  site.network = 'up';
  await page.evaluate(async () => (await navigator.serviceWorker.getRegistration())!.update());
  await expect.poll(() => waiting(page)).toBe(true);
  expect(await active(page)).toBe('one');

  const loads = { page: 0, other: 0 };
  page.on('load', () => loads.page++);
  other.on('load', () => loads.other++);
  await page.evaluate(() => {
    const { pwa } = window as unknown as Live;
    pwa.beforeUpdate(async () => {
      await new Promise((done) => setTimeout(done, 200));
      localStorage.setItem('order', document.body.dataset.build!);
    });
    void pwa.applyUpdate();
    void pwa.applyUpdate();
  });
  await expect.poll(async () => (await shown(page).catch(() => null))?.build).toBe('two');
  await page.waitForTimeout(700);
  expect(loads).toEqual({ page: 1, other: 0 });
  expect(await page.evaluate(() => localStorage.getItem('order'))).toBe('one');
  expect(await waiting(page)).toBe(false);
  // The other tab is still the old page. It was told, and can go on.
  expect(await shown(other)).toEqual({ page: '/draw', build: 'one' });
  await expect.poll(() => waiting(other)).toBe(true);
});
