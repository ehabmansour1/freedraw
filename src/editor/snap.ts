import { boxHit, elBox } from '@/engine/geometry';
import type { Box } from '@/engine/types';
import { resolver } from './actions/units';
import { els, type EditorState } from './store';

/**
 * Alignment while something is moved, resized or drawn: edges and middles line
 * up with those of other elements, and distances repeat those that are there.
 */

type Axis = 'x' | 'y';

/** A line where edges or middles meet. axis x: an upright line at x = at, from y to y. */
export interface Guide {
  axis: Axis;
  at: number;
  from: number;
  to: number;
}

/** One of several equal distances. axis x: measured sideways, from x to x, at height `at`. */
export interface Gap {
  axis: Axis;
  from: number;
  to: number;
  at: number;
}

export interface Snap {
  dx: number;
  dy: number;
  guides: Guide[];
  gaps: Gap[];
}

/** CSS pixels within which something is pulled into line. */
export const SNAP_PX = 6;

export const NO_SNAP: Snap = { dx: 0, dy: 0, guides: [], gaps: [] };

const SIZE = { x: 'w', y: 'h' } as const;
const CROSS = { x: 'y', y: 'x' } as const;
const EPS = 0.01;

const lo = (b: Box, a: Axis) => b[a];
const hi = (b: Box, a: Axis) => b[a] + b[SIZE[a]];
const mid = (b: Box, a: Axis) => b[a] + b[SIZE[a]] / 2;

/** Boxes to line up with: what is on screen and does not move itself. Lines and ink have no edges worth meeting. */
export function snapTargets(s: EditorState, moving: ReadonlySet<string>): Box[] {
  const view = { x: s.camera.x, y: s.camera.y, w: s.viewport.w / s.camera.z, h: s.viewport.h / s.camera.z };
  const resolve = resolver(s);
  return els(s).flatMap((el) => {
    if (moving.has(el.id) || el.type === 'line' || el.type === 'pen') return [];
    const box = elBox(el, resolve);
    return boxHit(view, box) ? [box] : [];
  });
}

/** Collects possible moves and keeps the smallest one within reach. Runs for every box on screen on every move. */
function nearest(tol: number) {
  let best = Infinity;
  return {
    offer(d: number) {
      if (Math.abs(d) <= tol && Math.abs(d) < Math.abs(best)) best = d;
    },
    get move() {
      return Number.isFinite(best) ? best : 0;
    },
  };
}

interface Neighbours {
  before: Box[];
  after: Box[];
}

/** What stands beside the box in the same row (or column), nearest first. */
function neighbours(box: Box, targets: Box[], a: Axis): Neighbours {
  const c = CROSS[a];
  const beside = targets.filter((t) => lo(t, c) < hi(box, c) && hi(t, c) > lo(box, c));
  const at = mid(box, a);
  return {
    before: beside.filter((t) => hi(t, a) <= at).sort((p, q) => hi(q, a) - hi(p, a)),
    after: beside.filter((t) => lo(t, a) >= at).sort((p, q) => lo(p, a) - lo(q, a)),
  };
}

/** The next one further out that does not overlap the first. */
const second = (list: Box[], a: Axis, side: 'before' | 'after') =>
  list.find((t, i) => i > 0 && (side === 'before' ? hi(t, a) < lo(list[0], a) : lo(t, a) > hi(list[0], a)));

function spacings(box: Box, targets: Box[], a: Axis): number[] {
  const { before, after } = neighbours(box, targets, a);
  const [p, q] = [before[0], after[0]];
  const size = box[SIZE[a]];
  const out: number[] = [];
  if (p && q && lo(q, a) - hi(p, a) > size) out.push((hi(p, a) + lo(q, a) - size) / 2 - lo(box, a));
  const pp = second(before, a, 'before');
  if (p && pp) out.push(hi(p, a) + lo(p, a) - hi(pp, a) - lo(box, a));
  const qq = second(after, a, 'after');
  if (q && qq) out.push(lo(q, a) - (lo(qq, a) - hi(q, a)) - hi(box, a));
  return out;
}

function guidesOf(box: Box, targets: Box[], a: Axis, own: number[]): Guide[] {
  const c = CROSS[a];
  const found = new Map<number, Guide>();
  const meet = (at: number, t: Box) => {
    const key = Math.round(at * 100);
    const g = found.get(key) ?? { axis: a, at, from: lo(box, c), to: hi(box, c) };
    found.set(key, { ...g, from: Math.min(g.from, lo(t, c)), to: Math.max(g.to, hi(t, c)) });
  };
  for (const t of targets) {
    for (const e of own) if (Math.abs(lo(t, a) - e) < EPS || Math.abs(hi(t, a) - e) < EPS) meet(e, t);
    if (own.length > 1 && Math.abs(mid(t, a) - mid(box, a)) < EPS) meet(mid(box, a), t);
  }
  return [...found.values()];
}

function gapsOf(box: Box, targets: Box[], a: Axis): Gap[] {
  const c = CROSS[a];
  const { before, after } = neighbours(box, targets, a);
  const [p, q] = [before[0], after[0]];
  const gap = (from: Box, to: Box): Gap => {
    const [top, bottom] = [Math.max(lo(from, c), lo(to, c)), Math.min(hi(from, c), hi(to, c))];
    return { axis: a, from: hi(from, a), to: lo(to, a), at: (top + bottom) / 2 };
  };
  const all: Gap[] = [];
  const pp = second(before, a, 'before');
  const qq = second(after, a, 'after');
  if (p) all.push(gap(p, box));
  if (q) all.push(gap(box, q));
  const own = all.length;
  if (p && pp) all.push(gap(pp, p));
  if (q && qq) all.push(gap(q, qq));
  const length = (g: Gap) => g.to - g.from;
  // Only distances that one of the box's own two repeats.
  return all.filter((g, i) => length(g) > EPS && all.some((o, k) => k !== i && (i < own || k < own) && Math.abs(length(o) - length(g)) < EPS));
}

/** How far to move a box so that it lines up. `tol` is in world units. */
export function snapBox(box: Box, targets: Box[], tol: number): Snap {
  const by = { x: 0, y: 0 };
  for (const a of ['x', 'y'] as const) {
    const near = nearest(tol);
    const [from, to, middle] = [lo(box, a), hi(box, a), mid(box, a)];
    for (const t of targets) {
      // Edges meet edges and middles meet middles; mixing them only looks like a mistake.
      near.offer(lo(t, a) - from);
      near.offer(hi(t, a) - from);
      near.offer(lo(t, a) - to);
      near.offer(hi(t, a) - to);
      near.offer(mid(t, a) - middle);
    }
    spacings(box, targets, a).forEach(near.offer);
    by[a] = near.move;
  }
  const at = { ...box, x: box.x + by.x, y: box.y + by.y };
  const axes = ['x', 'y'] as const;
  return {
    dx: by.x,
    dy: by.y,
    guides: axes.flatMap((a) => guidesOf(at, targets, a, [lo(at, a), hi(at, a)])),
    gaps: axes.flatMap((a) => gapsOf(at, targets, a)),
  };
}

/** The same for single edges of a box that is being resized or drawn: null leaves that direction alone. */
export function snapEdges(box: Box, edge: { x: number | null; y: number | null }, targets: Box[], tol: number): Snap {
  const move = (a: Axis) => {
    const e = edge[a];
    if (e === null) return 0;
    const near = nearest(tol);
    for (const t of targets) {
      near.offer(lo(t, a) - e);
      near.offer(hi(t, a) - e);
    }
    return near.move;
  };
  const [dx, dy] = [move('x'), move('y')];
  const guides = (a: Axis, by: number) => (edge[a] === null ? [] : guidesOf(box, targets, a, [edge[a] + by]));
  return { dx, dy, guides: [...guides('x', dx), ...guides('y', dy)], gaps: [] };
}
