import type { KeyboardEvent } from 'react';

/**
 * Next position for an arrow key, Home or End in a row or column of `count`
 * items, going round at the ends, or -1 for other keys. In Arabic the next
 * item is on the left.
 */
export function stepOf(e: KeyboardEvent<HTMLElement>, at: number, count: number, axis: 'row' | 'both'): number {
  if (e.altKey || e.ctrlKey || e.metaKey || at < 0) return -1;
  const rtl = getComputedStyle(e.currentTarget).direction === 'rtl';
  switch (e.key) {
    case 'Home':
      return 0;
    case 'End':
      return count - 1;
    case rtl ? 'ArrowLeft' : 'ArrowRight':
      return (at + 1) % count;
    case rtl ? 'ArrowRight' : 'ArrowLeft':
      return (at - 1 + count) % count;
    case 'ArrowDown':
      return axis === 'both' ? (at + 1) % count : -1;
    case 'ArrowUp':
      return axis === 'both' ? (at - 1 + count) % count : -1;
    default:
      return -1;
  }
}
