/** A value outside React, for useSyncExternalStore. */
export function createStore<T>(initial: T, onFirst?: () => void) {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set(next: T) {
      if (Object.is(next, value)) return;
      value = next;
      listeners.forEach((fn) => fn());
    },
    subscribe(fn: () => void) {
      listeners.add(fn);
      if (listeners.size === 1) onFirst?.();
      return () => void listeners.delete(fn);
    },
  };
}
