import { create } from 'zustand';
import type { Pt } from '@/engine/types';

/**
 * Right click, long press or the menu key on the canvas. The canvas selects
 * what is under the pointer and reports the place; the interface opens its
 * ContextMenu there.
 */
export interface MenuRequest {
  /** Viewport coordinates, as ContextMenu wants them. */
  x: number;
  y: number;
  /** The same place on the board. */
  world: Pt;
  /** Element under the pointer, null on empty paper. Locked elements count, so they can be unlocked. */
  target: string | null;
}

interface CanvasMenu {
  at: MenuRequest | null;
  open(at: MenuRequest): void;
  close(): void;
}

export const useCanvasMenu = create<CanvasMenu>()((set) => ({
  at: null,
  open: (at) => set({ at }),
  close: () => set({ at: null }),
}));
