import { createStore, type StoreApi } from 'zustand/vanilla';
import type { Pt } from '@/engine/types';
import type { Editor } from '../store';

/**
 * Where the pointer is on the board, in the space the board is seen in: for the
 * cursors of a shared board and for pasting under the pointer. Kept outside the
 * editor store, because it changes on every move and hardly anybody listens.
 */
interface Position {
  /** null while the pointer is not over the canvas. */
  at: Pt | null;
  /** The last place it was seen, also after it has left. */
  last: Pt | null;
}

const stores = new WeakMap<Editor, StoreApi<Position>>();

export function pointerPosition(editor: Editor): StoreApi<Position> {
  let store = stores.get(editor);
  if (!store) stores.set(editor, (store = createStore<Position>()(() => ({ at: null, last: null }))));
  return store;
}

/** Where something without a place of its own goes: under the pointer if that is on screen, otherwise the middle. */
export function dropPoint(editor: Editor): Pt {
  const { camera: c, viewport: v } = editor.getState();
  const { last } = pointerPosition(editor).getState();
  if (last && last.x > c.x && last.y > c.y && last.x < c.x + v.w / c.z && last.y < c.y + v.h / c.z) return last;
  return { x: c.x + v.w / 2 / c.z, y: c.y + v.h / 2 / c.z };
}
