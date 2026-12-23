import { create } from 'zustand';

/**
 * Pen mode: a stylus draws, one finger moves the board and a resting palm does
 * nothing. It switches itself on when a stylus first touches the canvas and is
 * remembered on this device until somebody switches it off.
 */
interface PenModeState {
  on: boolean;
  set(on: boolean): void;
}

const KEY = 'pen-mode';

function stored(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

export const usePenMode = create<PenModeState>()((set) => ({
  on: stored(),
  set(on) {
    try {
      localStorage.setItem(KEY, on ? '1' : '0');
    } catch {
      /* private mode: it lasts until the page closes */
    }
    set({ on });
  },
}));
