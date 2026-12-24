/*
 * Service worker: opens every board without a connection.
 *
 * Each deployment has one cache. While a version is being installed it fetches
 * the pages of the app together with every file they need, so a cached page
 * always fits its scripts. A version that could not be fetched completely is
 * never used; the next attempt goes on where this one stopped.
 *
 * Boards are not here. They live in IndexedDB, and /api is always asked over
 * the network. The only answers kept are pictures, which never change.
 */

// Sets self.BUILD. Browsers compare imported scripts as well, so a new
// deployment is noticed although nothing changed in this file.
importScripts('/sw-build.js');

const PREFIX = 'app-';
const VERSION = PREFIX + self.BUILD;
const PICTURES = 'pictures';
const SHARED = 'shared';
/** Put into a version's cache at the very end: when it is there, everything is. */
const COMPLETE = '/sw-build.js';

/** Pages that work offline. /draw shows every /d/… address. */
const SHELLS = ['/draw', '/boards', '/new', '/login', '/open', '/offline'];
const EXTRAS = ['/icons/icon-192.png'];
/** Other pages: the last copy seen is kept. */
const VISITED = /^\/(?:en|privacy|s\/[^/]+)?$/;
/** Their names change with their content, or they never change at all. */
const LASTING = /^\/(?:_next\/static|fonts|icons)\//;
/**
 * Half a megabyte that few boards use. Not part of the first download: kept when
 * a board needs them, or when the page says that the line costs nothing.
 */
const RARE = [
  '/fonts/playpen-sans-arabic-arabic-wght-normal.woff2',
  '/fonts/playpen-sans-arabic-latin-wght-normal.woff2',
  '/fonts/amiri-arabic-400-normal.woff2',
  '/fonts/amiri-arabic-700-normal.woff2',
];
const PICTURE = /^\/api\/drawings\/[^/]+\/(?:thumb|files\/[^/]+)$/;

const MAX_PICTURES = 400;
const MAX_VISITED = 40;

/** How long a page may take before its cached copy is shown. */
const PATIENCE = 3000;
/** Right after a failure there is no point in waiting that long again. */
const SHORT_PATIENCE = 400;
const MEMORY = 15_000;
let failedAt = 0;

/** A redirect, an error or a part of a file must never be shown again later. */
const isWhole = (response) => response.status === 200 && response.type === 'basic' && !response.redirected;

async function download(path, options) {
  const response = await fetch(path, options);
  if (!isWhole(response)) throw Object.assign(new Error(`${path} answered ${response.status}`), { gone: response.status === 404 });
  return response;
}

/** Looks in this version first, then in the other caches. */
async function find(path) {
  const own = await caches.open(VERSION);
  return (await own.match(path, { ignoreVary: true })) ?? caches.match(path, { ignoreVary: true });
}

async function store(name, key, response, max) {
  const cache = await caches.open(name);
  await cache.put(key, response);
  if (!max) return;
  // Oldest first.
  const keys = (await cache.keys()).filter((r) => name === PICTURES || VISITED.test(new URL(r.url).pathname));
  await Promise.all(keys.slice(0, -max).map((r) => cache.delete(r)));
}

/* ----------------------------------------------------------------- versions */

/**
 * Files named in a page, a style sheet or a script. Scripts name the parts they
 * load later as "static/immutable/chunks/…", so dialogs nobody has opened yet work too.
 */
function filesIn(text) {
  const names = text.match(/(?:\/_next\/)?static\/(?:immutable\/)?(?:chunks|css|media)\/[^"'`\\\s()<>?,]+\.(?:js|css|woff2)|\/fonts\/[\w-]+\.woff2/g);
  return new Set((names ?? []).map((name) => (name.startsWith('/') ? name : `/_next/${name}`)));
}

async function install() {
  const cache = await caches.open(VERSION);
  const seen = new Set();
  const needed = new Set([...SHELLS, ...EXTRAS]);
  const gone = [];

  async function add(path) {
    if (seen.has(path)) return;
    seen.add(path);
    // Copied from the version before when it has them, so that an update takes no font away.
    if (RARE.includes(path) && !(await find(path))) return;
    const page = SHELLS.includes(path);
    // Pages are fetched as a stranger sees them, so nothing personal is kept.
    let response;
    try {
      response = page
        ? await download(path, { cache: 'reload', credentials: 'omit' })
        : ((LASTING.test(path) && (await find(path))) || (await download(path)));
    } catch (error) {
      // Any other failure is the line's: the next attempt goes on from here.
      if (!error.gone) throw error;
      gone.push(path);
      return;
    }
    const inside = page || /\.(?:js|css)$/.test(path) ? filesIn(await response.clone().text()) : [];
    await cache.put(path, response);
    if (!path.endsWith('.js')) for (const name of inside) needed.add(name);
    await Promise.all([...inside].map(add));
  }

  await Promise.all([...needed].map(add));
  // What a script only mentions may not exist. What a page or a style sheet asks for has to.
  const missing = gone.find((path) => needed.has(path));
  if (missing) throw new Error(`${missing} is not there`);
  await cache.put(COMPLETE, new Response());
}

const isComplete = async (name) => Boolean(await (await caches.open(name)).match(COMPLETE));

async function activate() {
  // Storage may have been cleared while this version was waiting.
  if (!(await isComplete(VERSION))) await install().catch(() => {});

  // The version before this one stays: its open tabs may still ask for files
  // that the server no longer has.
  const others = (await caches.keys()).filter((name) => name.startsWith(PREFIX) && name !== VERSION);
  let previous;
  for (const name of others) if (await isComplete(name)) previous = name;
  await Promise.all(others.filter((name) => name !== previous).map((name) => caches.delete(name)));

  await self.registration.navigationPreload?.enable();
  await self.clients.claim();
}

self.addEventListener('install', (event) => event.waitUntil(install()));
self.addEventListener('activate', (event) => event.waitUntil(activate()));

const keep = (paths) => Promise.allSettled(paths.map((path) => lasting(path, path)));

self.addEventListener('message', (event) => {
  const { type, files } = event.data ?? {};
  if (type === 'build') event.ports[0].postMessage(self.BUILD);
  // Only the page decides when, see src/pwa/worker.ts.
  if (type === 'activate') self.skipWaiting();
  // Files that a page loaded before this worker was in charge.
  if (type === 'keep') event.waitUntil(keep(files.filter((path) => LASTING.test(path))));
  if (type === 'rare') event.waitUntil(keep(RARE));
});

/* ----------------------------------------------------------------- requests */

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.method === 'POST' && url.pathname === '/share-target') return event.respondWith(receive(request));
  if (request.method !== 'GET' || request.headers.has('range')) return;

  if (PICTURE.test(url.pathname)) event.respondWith(picture(event));
  else if (url.pathname.startsWith('/api/')) return;
  else if (request.mode === 'navigate') event.respondWith(navigate(event, url.pathname));
  else if (LASTING.test(url.pathname)) event.respondWith(lasting(url.pathname, request));
  // The app router asks for page data. When that fails it opens the page itself, and gets the cached one.
  else if (request.headers.has('rsc') && !request.headers.has('next-router-prefetch')) event.respondWith(inTime(fetch(request)));
});

/** The answer, or an error when it takes too long. */
async function inTime(answer) {
  const patience = Date.now() - failedAt < MEMORY ? SHORT_PATIENCE : PATIENCE;
  let timer;
  const late = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('too slow')), patience);
  });
  try {
    const response = await Promise.race([answer, late]);
    failedAt = 0;
    return response;
  } catch (error) {
    failedAt = Date.now();
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

async function navigate(event, path) {
  const answer = Promise.resolve(event.preloadResponse).then((early) => early ?? fetch(event.request));
  // Keeps the browser from complaining when the answer comes too late to be used.
  event.waitUntil(answer.catch(() => {}));
  const copy = await find(path.startsWith('/d/') ? '/draw' : path);
  try {
    // Nothing to show instead: then a slow page is better than none.
    const response = await (copy ? inTime(answer) : answer);
    if (copy && response.status >= 500) return copy;
    if (VISITED.test(path) && isWhole(response)) {
      event.waitUntil(store(VERSION, path, response.clone(), MAX_VISITED).catch(() => {}));
    }
    return response;
  } catch {
    return copy ?? (await find('/offline')) ?? Response.error();
  }
}

/** Kept by path alone. The request itself may also name the deployment (?dpl=…) that still has the file. */
async function lasting(path, request) {
  const copy = await find(path);
  if (copy) return copy;
  const response = await fetch(request);
  // A full disk must not keep the page from getting its file.
  if (isWhole(response)) await store(VERSION, path, response.clone()).catch(() => {});
  return response;
}

async function picture(event) {
  const { request } = event;
  const copy = await (await caches.open(PICTURES)).match(request, { ignoreVary: true });
  if (copy) return copy;
  const response = await fetch(request);
  // A thumbnail without its revision in the address may change.
  if (isWhole(response) && response.headers.get('cache-control')?.includes('immutable')) {
    event.waitUntil(store(PICTURES, request, response.clone(), MAX_PICTURES).catch(() => {}));
  }
  return response;
}

/** "Share to freedraw" from another app. The page /open picks it up, see src/pwa/shared.ts. */
async function receive(request) {
  try {
    const form = await request.formData();
    const text = (name) => String(form.get(name) ?? '');
    const files = form.getAll('files').filter((file) => file instanceof File && file.size > 0);
    await caches.delete(SHARED);
    const cache = await caches.open(SHARED);
    await Promise.all(files.map((file, i) => cache.put(`/shared/${i}`, new Response(file))));
    await cache.put(
      '/shared',
      Response.json({ title: text('title'), text: text('text'), url: text('url'), files: files.map((file) => file.name) }),
    );
  } catch {
    // Too large for the disk: the page says that nothing arrived.
  }
  return Response.redirect('/open?shared', 303);
}
