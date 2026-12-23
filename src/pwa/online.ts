'use client';

import { useSyncExternalStore } from 'react';
import { createStore } from './store';

/**
 * Whether the server can be reached. navigator.onLine only knows about the
 * cable: it says yes on a hotel network that lets nothing through. So "offline"
 * is believed at once, and "online" only after an answer from the server.
 */

const FIRST_RETRY = 4000;
const LAST_RETRY = 60_000;
const PROBE_LIMIT = 6000;

const store = createStore(true, start);
let retry: ReturnType<typeof setTimeout> | undefined;
let delay = FIRST_RETRY;
let started = false;

/** Reports how a real request went. Any answer counts, also an error from the server. */
export function noteNetwork(reached: boolean): void {
  clearTimeout(retry);
  if (reached) {
    delay = FIRST_RETRY;
  } else {
    retry = setTimeout(probe, delay);
    delay = Math.min(delay * 2, LAST_RETRY);
  }
  store.set(reached);
}

async function probe() {
  // A hidden page asks nothing; it catches up when it is shown.
  if (document.hidden) return;
  try {
    // A static file on the CDN, never answered by the service worker.
    await fetch('/api/config', { method: 'HEAD', cache: 'no-store', signal: AbortSignal.timeout(PROBE_LIMIT) });
    noteNetwork(true);
  } catch {
    noteNetwork(false);
  }
}

function start() {
  if (started) return;
  started = true;
  window.addEventListener('offline', () => noteNetwork(false));
  window.addEventListener('online', () => void probe());
  document.addEventListener('visibilitychange', () => !store.get() && void probe());
  if (navigator.onLine) void probe();
  else noteNetwork(false);
}

/** False while the server cannot be reached. True on the server and until proven otherwise. */
export const useOnline = (): boolean => useSyncExternalStore(store.subscribe, store.get, () => true);
