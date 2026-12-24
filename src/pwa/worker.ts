import { createStore } from './store';

/**
 * Registers the service worker and brings in new versions.
 *
 * A new version is downloaded in the background and waits. If this page came
 * from the network it is already the new one, and the worker takes over without
 * a word. Otherwise the person is asked, because a reload in the middle of a
 * drawing must be their decision.
 */

const CHECK_EVERY = 60 * 60_000;
/** Saving to the device takes a moment; a slow network must not hold the update up. */
const SAVE_LIMIT = 4000;
const TAKEOVER_LIMIT = 6000;

/** True while another version waits for a reload. */
export const updateStore = createStore(false);

const savers = new Set<() => Promise<unknown>>();

/** Runs before an update reloads the page: return beforeUpdate(() => handle.flush()) from an effect. */
export function beforeUpdate(save: () => Promise<unknown>): () => void {
  savers.add(save);
  return () => void savers.delete(save);
}

/** On in production; localStorage.sw switches it 'on' in development or 'off' anywhere. */
function wanted(): boolean {
  try {
    const choice = localStorage.getItem('sw');
    return choice ? choice === 'on' : process.env.NODE_ENV === 'production';
  } catch {
    return false;
  }
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

let registration: ServiceWorkerRegistration | undefined;
let reloading = false;

function buildOf(worker: ServiceWorker): Promise<string | null> {
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = (e: MessageEvent<string>) => resolve(e.data);
    worker.postMessage({ type: 'build' }, [port2]);
    setTimeout(() => resolve(null), 3000);
  });
}

/** Files that arrived before the worker was in charge of this page. */
function loadedFiles(): string[] {
  const urls = performance.getEntriesByType('resource').map((entry) => new URL(entry.name));
  return [...new Set(urls.filter((u) => u.origin === location.origin).map((u) => u.pathname))];
}

/**
 * Whether half a megabyte that may never be needed costs nobody anything. A
 * browser that does not tell counts as no: it keeps those fonts when a board uses them.
 */
function isFreeLine(): boolean {
  const line = (navigator as { connection?: { saveData?: boolean; type?: string; effectiveType?: string } }).connection;
  return !!line && !line.saveData && line.type !== 'cellular' && line.effectiveType === '4g';
}

export function startWorker(build: string): (() => void) | undefined {
  // A board embedded in somebody else's page is not the app.
  if (!('serviceWorker' in navigator) || window.top !== window.self) return;
  const sw = navigator.serviceWorker;
  if (!wanted()) {
    // Rejected where the browser blocks storage: then there is nothing to remove either.
    void sw.getRegistration('/').then((old) => old?.unregister()).catch(() => {});
    return;
  }

  const stop = new AbortController();
  const { signal } = stop;
  let hadController = sw.controller !== null;
  let checked = Date.now();

  async function offer(worker: ServiceWorker) {
    if ((await buildOf(worker)) === build) worker.postMessage({ type: 'activate' });
    else updateStore.set(true);
  }

  function watch(worker: ServiceWorker | null) {
    worker?.addEventListener(
      'statechange',
      // Without a controller it is the first visit, and there is nothing to replace.
      () => worker.state === 'installed' && sw.controller && void offer(worker),
      { signal },
    );
  }

  async function register() {
    const reg = await sw.register('/sw.js', { updateViaCache: 'none' });
    if (signal.aborted) return;
    registration = reg;
    if (reg.waiting && sw.controller) void offer(reg.waiting);
    watch(reg.installing);
    reg.addEventListener('updatefound', () => watch(reg.installing), { signal });
    const { active } = await sw.ready;
    active?.postMessage({ type: 'keep', files: loadedFiles() });
    // Browsers that tell about the line know quiet moments too.
    if (isFreeLine()) requestIdleCallback(() => active?.postMessage({ type: 'rare' }));
  }

  function check() {
    if (document.hidden || Date.now() - checked < CHECK_EVERY) return;
    checked = Date.now();
    void registration?.update().catch(() => {
      /* offline: the next check will find it */
    });
  }

  sw.addEventListener(
    'controllerchange',
    () => {
      const first = !hadController;
      hadController = true;
      // Another tab brought the new version in. This one goes on working and may follow later.
      if (!first && !reloading && sw.controller) {
        void buildOf(sw.controller).then((id) => id !== null && id !== build && updateStore.set(true));
      }
    },
    { signal },
  );
  document.addEventListener('visibilitychange', check, { signal });
  const timer = setInterval(check, CHECK_EVERY);

  // The app comes first: the worker downloads its files when the page has everything it needs.
  const start = () => void register().catch(() => {
    /* private windows and full disks: the app works without it, only not offline */
  });
  if (document.readyState === 'complete') start();
  else window.addEventListener('load', start, { once: true, signal });

  return () => {
    stop.abort();
    clearInterval(timer);
  };
}

/** Saves, lets the waiting version take over and reloads once. */
export async function applyUpdate(): Promise<void> {
  if (reloading) return;
  reloading = true;
  await Promise.race([Promise.allSettled([...savers].map((save) => save())), wait(SAVE_LIMIT)]);
  const next = registration?.waiting;
  if (next) {
    const taken = new Promise<void>((resolve) =>
      navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), { once: true }),
    );
    next.postMessage({ type: 'activate' });
    await Promise.race([taken, wait(TAKEOVER_LIMIT)]);
  }
  location.reload();
}
