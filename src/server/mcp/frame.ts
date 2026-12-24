import { getEl, type Editor } from '@/editor/store';
import { boxContains } from '@/engine/geometry';
import type { Box, Pt } from '@/engine/types';
import { FRAME } from './flow';
import { Problem } from './problem';

/** What belongs to a frame has to lie in it, or both would come apart at the next move. */

export function mustLieIn(name: string, at: Pt, frame: string, box: Box) {
  if (boxContains(box, at)) return;
  const [left, top, right, bottom] = [box.x, box.y, box.x + box.w, box.y + box.h].map(Math.round);
  throw new Problem(`The item "${name}" does not lie inside the frame "${frame}". Places are counted on the board, not from the frame: give x and y inside ${left}, ${top} to ${right}, ${bottom}, or leave them out.`);
}

/** Makes a frame large enough for something new, and every frame around it. Adds those that grew to `grown`. */
export function growFrame(editor: Editor, id: string, { x, y, w, h }: Box, grown: Set<string>, inner: string[] = []) {
  const s = editor.getState();
  const frame = getEl(s, id);
  if (!frame || inner.includes(id)) return;
  const [right, bottom] = [frame.x + frame.w, frame.y + frame.h];
  if (x >= frame.x && y >= frame.y && x + w <= right && y + h <= bottom) return;
  const [left, top] = [Math.min(frame.x, x - FRAME.pad), Math.min(frame.y, y - FRAME.pad)];
  const box = { x: left, y: top, w: Math.max(right, x + w + FRAME.pad) - left, h: Math.max(bottom, y + h + FRAME.pad) - top };
  s.patch([id], () => box);
  grown.add(id);
  if (frame.frame) growFrame(editor, frame.frame, box, grown, [...inner, id]);
}

/** A frame that got larger may lie on its neighbours now, and nobody asked for that. */
export const saysGrown = (editor: Editor, grown: Iterable<string>): string[] =>
  [...grown].flatMap((id) => {
    const frame = getEl(editor.getState(), id);
    return frame ? [`The frame "${id}" grew to ${Math.round(frame.w)} × ${Math.round(frame.h)} to hold what is new in it.`] : [];
  });
