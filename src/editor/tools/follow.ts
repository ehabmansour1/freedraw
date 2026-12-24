import { createStore, type StoreApi } from 'zustand/vanilla';
import type { El, LineEl, Op } from '@/engine/types';
import type { Editor } from '../store';

/**
 * Pointing at something draws its lines thicker, which is how a reader follows
 * one path through a dense map. Which element that is belongs to the pointer,
 * not to the board, so it is kept outside the editor store.
 */
interface Followed {
  id: string | null;
}

const stores = new WeakMap<Editor, StoreApi<Followed>>();

export function followed(editor: Editor): StoreApi<Followed> {
  let store = stores.get(editor);
  if (!store) stores.set(editor, (store = createStore<Followed>()(() => ({ id: null }))));
  return store;
}

/** Follows the lines of an element from now on, or none. */
export function follow(editor: Editor, el: El | null) {
  const store = followed(editor);
  const id = el?.id ?? null;
  if (store.getState().id !== id) store.setState({ id });
}

/** The lines that begin or end at an element. */
export const linesAt = (list: El[], id: string): LineEl[] =>
  list.filter((el): el is LineEl => el.type === 'line' && (el.start?.id === id || el.end?.id === id));

const THICKER = 1.8;

const thick = new WeakMap<Op[], Op[]>();

/** The same drawing with a stronger stroke. Remembered, because the canvas keeps parsed paths per list. */
export function thicker(ops: Op[]): Op[] {
  let list = thick.get(ops);
  if (!list) thick.set(ops, (list = ops.map((op) => (op.t === 'path' && op.stroke ? { ...op, sw: (op.sw ?? 1) * THICKER } : op))));
  return list;
}
