import { boxContains, boxHit, elBox, hitEl, inPolygon, outline } from '@/engine/geometry';
import type { El, Pt } from '@/engine/types';
import { resolver } from '../actions/units';
import { els, type EditorState } from '../store';

/** What is under the pointer. */

interface Which {
  /** Also the locked ones, which are looked through otherwise. */
  locked?: boolean;
}

/** The topmost element whose drawing is at a point. */
export function hitTop(s: EditorState, at: Pt, tol: number, o: Which & { test?: (el: El) => boolean } = {}): El | null {
  const resolve = resolver(s);
  return els(s).findLast((el) => (o.locked || !el.locked) && (o.test?.(el) ?? true) && hitEl(el, at, tol, resolve)) ?? null;
}

/** The empty middle of an outlined shape belongs to the shape, unless it is a box around other things. */
function hostOf(s: EditorState, at: Pt, o: Which): El | null {
  const list = els(s);
  const resolve = resolver(s);
  const around = (box: El) => list.some((el) => el !== box && el.type !== 'line' && boxContains(elBox(box), elBox(el, resolve)));
  return list.findLast((el) => el.type === 'shape' && (o.locked || !el.locked) && boxHit(elBox(el), at) && inPolygon(at, outline(el)) && !around(el)) ?? null;
}

/** What a press at a point takes hold of. The eraser does not ask this: it only takes away what it touches. */
export const pointedAt = (s: EditorState, at: Pt, tol: number, o: Which = {}): El | null => hitTop(s, at, tol, o) ?? hostOf(s, at, o);
