import { useSyncExternalStore } from 'react';

/** A small choice that belongs to this device, not to the board: is the map open, recent commands. */
export interface DeviceSetting {
  get(): string | null;
  set(value: string): void;
  /** null on the server and until something was chosen. */
  use(): string | null;
}

export function deviceSetting(key: string): DeviceSetting {
  const listeners = new Set<() => void>();
  let fallback: string | null = null;
  const get = () => {
    try {
      return localStorage.getItem(key);
    } catch {
      return fallback;
    }
  };
  const subscribe = (fn: () => void) => {
    listeners.add(fn);
    window.addEventListener('storage', fn);
    return () => {
      listeners.delete(fn);
      window.removeEventListener('storage', fn);
    };
  };
  return {
    get,
    set(value) {
      fallback = value;
      try {
        localStorage.setItem(key, value);
      } catch {
        /* private mode: the choice lasts until the page closes */
      }
      listeners.forEach((fn) => fn());
    },
    use: () => useSyncExternalStore(subscribe, get, () => null),
  };
}
