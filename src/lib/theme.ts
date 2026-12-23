'use client';

import { useSyncExternalStore } from 'react';
import { paperColor } from '@/engine/theme';
import type { Theme } from '@/engine/types';

export type ThemeChoice = 'system' | Theme;

const KEY = 'theme';
const CHOICES: readonly string[] = ['system', 'light', 'dark', 'chalk'];
const listeners = new Set<() => void>();

/** Same rule as the boot script in app/layout.tsx: no stored value means system. */
function choice(): ThemeChoice {
  try {
    const stored = localStorage.getItem(KEY);
    return stored && CHOICES.includes(stored) ? (stored as ThemeChoice) : 'system';
  } catch {
    return 'system';
  }
}

const systemDark = () => matchMedia('(prefers-color-scheme: dark)');
const resolved = (): Theme => {
  const c = choice();
  return c === 'system' ? (systemDark().matches ? 'dark' : 'light') : c;
};

function apply() {
  const theme = resolved();
  document.documentElement.dataset.theme = theme;
  // The title bar of the installed app follows the chosen theme, not only the system one.
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', paperColor(theme)));
}

function sync() {
  apply();
  listeners.forEach((fn) => fn());
}

/** Another tab changed the theme. A null key means the whole storage was cleared. */
const onStorage = (e: StorageEvent) => {
  if (e.key === KEY || e.key === null) sync();
};

function subscribe(fn: () => void) {
  if (!listeners.size) {
    systemDark().addEventListener('change', sync);
    window.addEventListener('storage', onStorage);
    apply();
  }
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
    if (listeners.size) return;
    systemDark().removeEventListener('change', sync);
    window.removeEventListener('storage', onStorage);
  };
}

export function setTheme(next: ThemeChoice) {
  try {
    localStorage.setItem(KEY, next);
  } catch {
    /* private mode: nothing to remember, the system theme stays */
  }
  sync();
}

/** `theme` is what is on screen, `choice` is what the person picked. */
export function useTheme(): { theme: Theme; choice: ThemeChoice; setTheme: (next: ThemeChoice) => void } {
  const theme = useSyncExternalStore<Theme>(subscribe, resolved, () => 'light');
  const picked = useSyncExternalStore<ThemeChoice>(subscribe, choice, () => 'system');
  return { theme, choice: picked, setTheme };
}
