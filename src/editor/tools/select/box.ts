import { resolveLine } from '@/engine/connect';
import { boundsOf, center, growBox, rotate } from '@/engine/geometry';
import { drawAngle } from '@/engine/render';
import { corners } from '@/engine/sketch';
import type { Box, El, ElType, Op, Pt, Theme } from '@/engine/types';
import { resolver } from '../../actions/units';
import { selected, type EditorState } from '../../store';
import { accent, boxPath, circlePath, line, path, turnOps } from '../marks';

/** The box around the selection and its handles. */

export interface Selection {
  list: El[];
  /** The only selected element, if there is just one. */
  single: El | null;
  box: Box;
  /** Rotation of the box around its middle; 0 for several elements. */
  angle: number;
}

type Dir = -1 | 0 | 1;

export interface Handle {
  kind: 'size' | 'turn';
  /** Side of the box it moves. */
  hx: Dir;
  hy: Dir;
  at: Pt;
}

/** What is selected, except a single line: that has handles of its own. */
export function selectionOf(s: EditorState): Selection | null {
  const list = selected(s);
  if (!list.length) return null;
  const single = list.length === 1 ? list[0] : null;
  if (single?.type === 'line') return null;
  if (single) return { list, single, box: { x: single.x, y: single.y, w: single.w, h: single.h }, angle: drawAngle(single, s.viewLang) };
  return { list, single: null, box: boundsOf(list, resolver(s))!, angle: 0 };
}

const TURNS = new Set<ElType>(['shape', 'note', 'text', 'pen', 'image', 'line']);

/** Paper between an element and the box around it, in CSS pixels. */
export const PAD = 5;
const SIDE_ROOM = 44;
const CORNER = { fine: 4.5, coarse: 7 };
const GRIP = { fine: 9, coarse: 20 };
const TURN_AWAY = { fine: 19, coarse: 30 };

const SIDES: [Dir, Dir][] = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const CORNERS: [Dir, Dir][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];

/** The sides that can be pulled, depending on what is selected. */
function sidesOf({ list, single }: Selection): [Dir, Dir][] {
  if (single?.type === 'image') return [];
  // The height of these follows from their text.
  if (single?.type === 'text' || single?.type === 'legend') return SIDES.filter(([hx]) => hx);
  // Turned elements cannot be stretched in one direction without slanting.
  if (!single && list.some((el) => el.angle)) return [];
  return SIDES;
}

const place = (sel: Selection, p: Pt) => rotate(p, center(sel.box), sel.angle);

function handlesOf(sel: Selection, px: (v: number) => number, coarse: boolean): Handle[] {
  const free = sel.list.filter((el) => !el.locked);
  if (!free.length) return [];
  const b = growBox(sel.box, px(PAD));
  const at = (hx: Dir, hy: Dir) => place(sel, { x: b.x + (b.w * (hx + 1)) / 2, y: b.y + (b.h * (hy + 1)) / 2 });
  const room = { x: b.w >= px(SIDE_ROOM), y: b.h >= px(SIDE_ROOM) };
  // On something tiny the four corners would leave no place to grab the element itself.
  const corners = room.x || room.y ? CORNERS : CORNERS.slice(2, 3);
  const out: Handle[] = [];
  if (free.every((el) => TURNS.has(el.type))) {
    const away = px(TURN_AWAY[coarse ? 'coarse' : 'fine']) * Math.SQRT1_2;
    out.push({ kind: 'turn', hx: 1, hy: -1, at: place(sel, { x: b.x + b.w + away, y: b.y - away }) });
  }
  if (sel.single?.type !== 'legend') out.push(...corners.map(([hx, hy]): Handle => ({ kind: 'size', hx, hy, at: at(hx, hy) })));
  for (const [hx, hy] of sidesOf(sel)) if (hx ? room.y : room.x) out.push({ kind: 'size', hx, hy, at: at(hx, hy) });
  return out;
}

/** The handle under the pointer. Along a side the whole edge counts, not only its middle. */
export function handleAt(sel: Selection, p: Pt, px: (v: number) => number, coarse: boolean): Handle | null {
  const grip = px(GRIP[coarse ? 'coarse' : 'fine']);
  const handles = handlesOf(sel, px, coarse);
  const hit = handles.find((h) => Math.hypot(h.at.x - p.x, h.at.y - p.y) <= grip * (h.hx && h.hy ? 1 : 0.8));
  if (hit) return hit;
  const b = growBox(sel.box, px(PAD));
  const q = rotate(p, center(sel.box), -sel.angle);
  const reach = grip * 0.5;
  return handles.find((h) => {
    if (h.kind !== 'size' || (h.hx && h.hy)) return false;
    const edge = h.hx ? b.x + (b.w * (h.hx + 1)) / 2 : b.y + (b.h * (h.hy + 1)) / 2;
    const [off, along, from, to] = h.hx ? [q.x - edge, q.y, b.y, b.y + b.h] : [q.y - edge, q.x, b.x, b.x + b.w];
    return Math.abs(off) <= reach && along >= from && along <= to;
  }) ?? null;
}

export const insideBox = (sel: Selection, p: Pt) => {
  const q = rotate(p, center(sel.box), -sel.angle);
  const { x, y, w, h } = sel.box;
  return q.x >= x && q.x <= x + w && q.y >= y && q.y <= y + h;
};

const CURSORS = ['ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize'];

/** The arrow cursor that points along the handle, also on a turned box. */
export function cursorOf(h: Handle, angle: number): string {
  if (h.kind === 'turn') return 'grab';
  const turn = Math.atan2(h.hy, h.hx) + angle;
  return CURSORS[((Math.round(turn / (Math.PI / 4)) % 4) + 4) % 4];
}

/** Frame and handles, in world units. */
export function handleOps(sel: Selection, theme: Theme, paper: string, px: (v: number) => number, coarse: boolean): Op[] {
  const color = accent(theme);
  const size = coarse ? 'coarse' : 'fine';
  const b = growBox(sel.box, px(PAD));
  const at = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([x, y]) => place(sel, { x: b.x + b.w * x, y: b.y + b.h * y }));
  const frame = `M${at.map((p) => `${p.x} ${p.y}`).join(' L')} Z`;
  const locked = sel.list.every((el) => el.locked);
  const ops: Op[] = [{ t: 'path', d: frame, stroke: color, sw: px(1), alpha: 0.75, dash: locked ? [px(4), px(4)] : undefined }];
  for (const h of handlesOf(sel, px, coarse)) {
    if (h.kind === 'turn') ops.push(...turnOps(h.at, px(coarse ? 8 : 6), color, px(1.6)));
    else if (h.hx && h.hy) ops.push({ t: 'path', d: circlePath(h.at, px(CORNER[size])), fill: paper, stroke: color, sw: px(1.5) });
    else if (coarse) ops.push({ t: 'path', d: circlePath(h.at, px(4)), fill: paper, stroke: color, sw: px(1.25) });
  }
  return ops;
}

/** Above this many, thin boxes around each part would only be noise. */
const MOST_PARTS = 400;

/** A box around an element as it is turned, or the route of a line. */
export function aroundEl(s: EditorState, el: El, pad: number): string {
  if (el.type === 'line') return path(...resolveLine(el, resolver(s)).points);
  const b = growBox(el, pad);
  const angle = drawAngle(el, s.viewLang);
  if (!angle) return boxPath(b);
  return `${path(...corners(b).map((p) => rotate(p, center(el), angle)))} Z`;
}

/** Thin marks around everything that is selected, for when there are no handles. */
export function outlineOps(s: EditorState, px: (v: number) => number): Op[] {
  const list = selected(s);
  if (!list.length) return [];
  // Attached lines run between the others. Leaving them out saves finding all their routes on every move.
  const all = list.length > MOST_PARTS ? boundsOf(list.filter((el) => el.type !== 'line' || (!el.start && !el.end))) : null;
  const d = all ? boxPath(growBox(all, px(PAD))) : list.map((el) => aroundEl(s, el, px(list.length > 1 ? 2 : PAD))).join(' ');
  return [line(d, accent(s.theme), px(1), { alpha: 0.7 })];
}
