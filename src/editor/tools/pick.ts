import { hitEl } from '@/engine/geometry';
import type { El, Pt } from '@/engine/types';
import { resolver } from '../actions/units';
import { els, type EditorState } from '../store';

/** What is under the pointer. */

/** The topmost element at a point. Locked ones are looked through unless asked for. */
export function hitTop(s: EditorState, at: Pt, tol: number, o: { locked?: boolean; test?: (el: El) => boolean } = {}): El | null {
  const resolve = resolver(s);
  return els(s).findLast((el) => (o.locked || !el.locked) && (o.test?.(el) ?? true) && hitEl(el, at, tol, resolve)) ?? null;
}
