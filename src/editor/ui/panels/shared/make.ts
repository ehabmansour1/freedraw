import { generateNKeysBetween } from 'fractional-indexing';
import { boundsOf } from '@/engine/geometry';
import { measureEl } from '@/engine/render';
import { bi, DEFAULT_STYLE } from '@/engine/theme';
import type {
  Base, Bi, Box, El, FrameEl, LegendEl, NoteEl, PenEl, ShapeEl, TableEl, TextEl, TimelineEl,
} from '@/engine/types';
import { newId, newSeed } from '@/editor/store';

/** New elements with everything filled in. The panels say only what differs. */

const base = (box: Box): Base => ({
  ...DEFAULT_STYLE,
  ...box,
  id: newId(),
  angle: 0,
  seed: newSeed(),
  groups: [],
  frame: null,
  locked: false,
  link: null,
  z: 'a0',
  version: 0,
  nonce: 0,
  updated: 0,
  deleted: false,
});

export const shape = (box: Box, o: Partial<ShapeEl> = {}): ShapeEl => ({
  ...base(box), type: 'shape', kind: 'rect', title: bi(), body: bi(), font: 'hand', fontSize: 22, align: 'center', status: null, badge: null, ...o,
});

export const note = (box: Box, o: Partial<NoteEl> = {}): NoteEl => ({
  ...base(box), type: 'note', title: bi(), body: bi(), tag: '', font: 'hand', fontSize: 20, align: 'start', status: null, ...o,
});

export const frame = (box: Box, title: Bi): FrameEl => ({ ...base(box), type: 'frame', title });

export const legend = (box: Box): LegendEl => ({ ...base(box), type: 'legend' });

export const timeline = (box: Box, o: Pick<TimelineEl, 'title' | 'items'>): TimelineEl => ({ ...base(box), type: 'timeline', ...o });

export const table = (box: Box, o: Pick<TableEl, 'cells' | 'cols' | 'rows'>): TableEl => ({
  ...base(box), type: 'table', header: true, font: 'hand', fontSize: 18, ...o,
});

export const pen = (at: { x: number; y: number }, pts: number[], o: Partial<PenEl> = {}): PenEl => {
  const xs = pts.filter((_, i) => i % 3 === 0);
  const ys = pts.filter((_, i) => i % 3 === 1);
  return { ...base({ ...at, w: Math.max(...xs), h: Math.max(...ys) }), type: 'pen', mode: 'pen', pts, ...o };
};

/** Size of a text in its larger language. */
function sizeOf(el: TextEl): { w: number; h: number } {
  const [a, b] = [measureEl(el, 'ar'), measureEl(el, 'en')];
  return { w: Math.max(a.w, b.w), h: Math.max(a.h, b.h) };
}

/** Text that is as large as its words need, around the middle of a point. */
export function text(center: { x: number; y: number }, words: Bi, o: Partial<TextEl> = {}): TextEl {
  const el: TextEl = {
    ...base({ ...center, w: 1, h: 1 }), type: 'text', text: words, font: 'hand', fontSize: 28, align: 'center', autoWidth: true, underline: false, ...o,
  };
  const { w, h } = sizeOf(el);
  return { ...el, x: center.x - w / 2, y: center.y - h / 2, w, h };
}

/** Makes a box tall enough for its text in both languages. */
export function grown<T extends El>(el: T): T {
  return { ...el, h: Math.max(el.h, measureEl(el, 'ar').h, measureEl(el, 'en').h) };
}

/** Puts elements in one group. */
export function grouped(els: El[]): El[] {
  const id = newId();
  return els.map((el) => ({ ...el, groups: [...el.groups, id] }));
}

/** Gives a list its stacking order, first element at the bottom. */
export function stacked(els: El[]): El[] {
  const keys = generateNKeysBetween(null, null, els.length);
  return els.map((el, i) => ({ ...el, z: keys[i] }));
}

/** Moves a drawing so that its middle lies on a point. */
export function centredOn(els: El[], at: { x: number; y: number }): El[] {
  const byId = new Map(els.map((e) => [e.id, e]));
  const b = boundsOf(els, (id) => byId.get(id));
  if (!b) return els;
  const [dx, dy] = [at.x - b.x - b.w / 2, at.y - b.y - b.h / 2];
  return els.map((el) => ({ ...el, x: el.x + dx, y: el.y + dy }));
}
