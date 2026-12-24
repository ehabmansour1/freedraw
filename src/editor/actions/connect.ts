import { boxHit, elBox, growBox } from '@/engine/geometry';
import { bi } from '@/engine/theme';
import type { Box, El, Pt } from '@/engine/types';
import { els, getEl, newId, newSeed, selected, type Editor, type EditorState } from '../store';
import { makeEl } from './make';
import { frameAt, resolver, sharedHome } from './units';

/** Growing a diagram from a box: a new box next to it, already connected. */

export type Side = 'left' | 'right' | 'up' | 'down';

const WAY: Record<Side, Pt> = { left: { x: -1, y: 0 }, right: { x: 1, y: 0 }, up: { x: 0, y: -1 }, down: { x: 0, y: 1 } };
/** Paper between the two boxes, enough for an arrow with a short label. */
const GAP = { x: 96, y: 72 };
const NODE = { w: 180, h: 96 };
const TRIES = 9;

/** Things that a diagram is made of, and that offer to grow. */
export const isNode = (el: El) => el.type === 'shape' || el.type === 'note';

/** An empty box like the one it grows from. */
function sibling(editor: Editor, from: El, at: Pt): El {
  const size = isNode(from) ? { w: from.w, h: from.h } : NODE;
  const box = { x: at.x - size.w / 2, y: at.y - size.h / 2, ...size };
  if (!isNode(from)) return makeEl(editor, 'shape', box);
  const fresh = {
    ...box, id: newId(), seed: newSeed(), z: editor.getState().topZ()[0], angle: 0, groups: [], frame: null, link: null, locked: false, version: 0, nonce: 0,
    title: bi(), body: bi(), status: null,
  };
  return from.type === 'shape' ? { ...from, ...fresh, badge: null } : ({ ...from, ...fresh, tag: '' } as El);
}

/** The first free place on that side: straight ahead, then alternately beside it. */
function freePlace(s: EditorState, from: Box, { w, h }: { w: number; h: number }, side: Side): Pt {
  const way = WAY[side];
  const across = way.x ? h + 36 : w + 48;
  const taken = els(s).filter((el) => el.type !== 'line' && el.type !== 'frame').map((el) => growBox(elBox(el), 12));
  const c = { x: from.x + from.w / 2 + way.x * ((from.w + w) / 2 + GAP.x), y: from.y + from.h / 2 + way.y * ((from.h + h) / 2 + GAP.y) };
  for (let i = 0; i < TRIES; i++) {
    const off = Math.ceil(i / 2) * (i % 2 ? 1 : -1) * across;
    const at = { x: c.x + (way.x ? 0 : off), y: c.y + (way.y ? 0 : off) };
    const box = { x: at.x - w / 2, y: at.y - h / 2, w, h };
    if (!taken.some((b) => boxHit(b, box))) return at;
  }
  return c;
}

/**
 * Adds a box connected to `id`, on one side of it or around a point, and opens
 * its title for typing. The canvas closes the undo step when the typing ends.
 */
export function growFrom(editor: Editor, id: string, to: Side | Pt) {
  const s = editor.getState();
  const from = getEl(s, id);
  if (!from || from.type === 'line' || from.type === 'frame') return;
  const at = typeof to === 'string' ? freePlace(s, elBox(from), isNode(from) ? from : NODE, to) : to;
  const node = sibling(editor, from, at);
  const middle = (end: string) => ({ id: end, fx: 0.5, fy: 0.5 });
  const line = makeEl(editor, 'line', { x: from.x + from.w / 2, y: from.y + from.h / 2, w: node.x - from.x, h: node.y - from.y }, { start: middle(from.id), end: middle(node.id) });
  const [below, above] = s.topZ(2);
  const placed = { ...node, z: above, frame: frameAt(s, node)?.id ?? null };
  s.begin();
  s.put([{ ...line, z: below, frame: sharedHome([from, placed], resolver(s)) }, placed]);
  s.select([node.id]);
  s.set({ editing: { id: node.id, field: 'title' } });
}

/** Grows the diagram from the selected element. */
export function quickConnect(editor: Editor, side: Side) {
  const list = selected(editor.getState());
  if (list.length === 1) growFrom(editor, list[0].id, side);
}

/** Connects two elements that are already there. */
export function connect(editor: Editor, from: string, to: string) {
  const s = editor.getState();
  const resolve = resolver(s);
  const [a, b] = [resolve(from), resolve(to)];
  if (!a || !b || a === b) return;
  const line = makeEl(editor, 'line', { x: a.x + a.w / 2, y: a.y + a.h / 2, w: b.x - a.x, h: b.y - a.y }, {
    start: { id: from, fx: 0.5, fy: 0.5 }, end: { id: to, fx: 0.5, fy: 0.5 }, frame: sharedHome([a, b], resolve),
  });
  s.put([line]);
  s.select([line.id]);
}
