import { createStore } from './store';

/** Chromium only, so it is not in the DOM types. */
interface InstallPromptEvent extends Event {
  prompt(): Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/** prompt: the browser asks by itself. steps: we explain how. null: installed already, or not possible. */
export type InstallWay = 'prompt' | 'steps' | null;

const saved = createStore<InstallPromptEvent | null>(null);
const steps = createStore(false);

if (typeof window !== 'undefined') {
  // Comes once per page, early, whether or not a button is on the screen yet.
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    saved.set(e as InstallPromptEvent);
  });
  window.addEventListener('appinstalled', () => saved.set(null));
}

export const isInstalled = () =>
  matchMedia('(display-mode: standalone)').matches || ('standalone' in navigator && navigator.standalone === true);

/** iPads call themselves Macs, but no Mac has a touch screen. */
const isApplePhoneOrTablet = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export const installStore = {
  subscribe(fn: () => void) {
    const off = [saved.subscribe(fn), steps.subscribe(fn)];
    return () => off.forEach((stop) => stop());
  },
  way: (): InstallWay => (isInstalled() ? null : saved.get() ? 'prompt' : isApplePhoneOrTablet() ? 'steps' : null),
  steps: steps.get,
};

export const closeSteps = () => steps.set(false);

/** Installs the app, or shows how to do it by hand. Must be called from a click. */
export async function install(): Promise<void> {
  const event = saved.get();
  if (!event) {
    if (installStore.way() === 'steps') steps.set(true);
    return;
  }
  // The browser lets the event be used once.
  saved.set(null);
  await event.prompt();
}
