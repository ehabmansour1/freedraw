import { bendTo, resolveLine, type Resolve } from '@/engine/connect';
import { boxHit, nearestOnPath, pointsBox, segmentDistance } from '@/engine/geometry';
import { textBlock, type RenderCtx } from '@/engine/render';
import type { LineEl, Op, Pt, Theme } from '@/engine/types';
import { resolver } from '../../actions/units';
import type { Surface } from '../../pointer/surface';
import { holdAt, holdOps, separate, type Hold } from '../bind';
import { accent, circlePath } from '../marks';
import type { ToolEvent } from '../types';
import type { Drag } from './drag';

/** Handles of a single line: its ends, its bow, its corners and its label. */

export interface LineHandle {
  /** end: 0 is the start. bow: bends a line of two points. corner: a stored middle point. add: makes a new corner. */
  kind: 'end' | 'bow' | 'corner' | 'add';
  i: number;
  at: Pt;
}

const GRIP = { fine: 9, coarse: 20 };

/** A point on the drawn path, at a share of its length. */
function along(points: Pt[], t: number): Pt {
  const lengths = points.slice(1).map((p, i) => Math.hypot(p.x - points[i].x, p.y - points[i].y));
  let left = lengths.reduce((a, b) => a + b, 0) * t;
  const i = lengths.findIndex((l) => (left -= l) <= 0);
  if (i < 0) return points[points.length - 1];
  const k = lengths[i] ? 1 + left / lengths[i] : 0;
  return { x: points[i].x + (points[i + 1].x - points[i].x) * k, y: points[i].y + (points[i + 1].y - points[i].y) * k };
}

const count = (line: LineEl) => line.pts.length / 2;
const pointOf = (line: LineEl, i: number): Pt => ({ x: line.x + line.pts[i * 2], y: line.y + line.pts[i * 2 + 1] });

/** All points as they are seen: the stored ones of an attached end may be out of date. */
function seenPoints(line: LineEl, resolve: Resolve): Pt[] {
  const g = resolveLine(line, resolve);
  const last = count(line) - 1;
  return Array.from({ length: last + 1 }, (_, i) => (i === 0 ? g.a : i === last ? g.b : pointOf(line, i)));
}

/** Bends instead of getting corners: every two-point line that is not straight. */
const bows = (line: LineEl) => count(line) === 2 && line.routing !== 'straight';

/** The bow handle steps aside for a label that sits in the middle. */
const bowPlace = (line: LineEl) => ((line.label.ar || line.label.en) && Math.abs(line.labelAt - 0.5) < 0.2 ? 0.25 : 0.5);

function lineHandles(line: LineEl, resolve: Resolve, px: (v: number) => number): LineHandle[] {
  const g = resolveLine(line, resolve);
  const last = count(line) - 1;
  const ends: LineHandle[] = [{ kind: 'end', i: 0, at: g.a }, { kind: 'end', i: last, at: g.b }];
  const long = Math.hypot(g.b.x - g.a.x, g.b.y - g.a.y) > px(56);
  if (line.locked) return [];
  if (bows(line)) return long || line.start?.id === line.end?.id ? [...ends, { kind: 'bow', i: 0, at: along(g.points, bowPlace(line)) }] : ends;
  const at = seenPoints(line, resolve);
  const corners = at.slice(1, -1).map((p, i): LineHandle => ({ kind: 'corner', i: i + 1, at: p }));
  const adds = at.slice(1).flatMap((p, i): LineHandle[] => {
    const q = at[i];
    if (Math.hypot(p.x - q.x, p.y - q.y) < px(48)) return [];
    // On a curve the middle of the chord is not on the line.
    const mid = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
    return [{ kind: 'add', i: i + 1, at: line.routing === 'curve' ? nearestOnPath(mid, g.points, false).pt : mid }];
  });
  return [...ends, ...corners, ...adds];
}

export function lineHandleAt(line: LineEl, p: Pt, resolve: Resolve, px: (v: number) => number, coarse: boolean): LineHandle | null {
  const grip = px(GRIP[coarse ? 'coarse' : 'fine']);
  return lineHandles(line, resolve, px).find((h) => Math.hypot(h.at.x - p.x, h.at.y - p.y) <= grip) ?? null;
}

export function lineHandleOps(line: LineEl, resolve: Resolve, theme: Theme, paper: string, px: (v: number) => number, coarse: boolean): Op[] {
  const color = accent(theme);
  const big = coarse ? 1.5 : 1;
  return lineHandles(line, resolve, px).map((h): Op => {
    if (h.kind === 'end' || h.kind === 'corner') return { t: 'path', d: circlePath(h.at, px(5 * big)), fill: paper, stroke: color, sw: px(1.5) };
    return { t: 'path', d: circlePath(h.at, px(4 * big)), fill: color, stroke: paper, sw: px(1.5), alpha: h.kind === 'add' ? 0.55 : 1 };
  });
}

/** Writes points in world units into a line and keeps its box in step. */
export function withPoints(line: LineEl, pts: Pt[]): LineEl {
  const box = pointsBox(pts);
  return { ...line, ...box, pts: pts.flatMap((p) => [p.x - box.x, p.y - box.y]) };
}

const STEP = Math.PI / 12;

/** The point nearest to `p` on a ray from `from` in steps of 15 degrees. */
export function stepped(from: Pt, p: Pt): Pt {
  const a = Math.round(Math.atan2(p.y - from.y, p.x - from.x) / STEP) * STEP;
  const l = (p.x - from.x) * Math.cos(a) + (p.y - from.y) * Math.sin(a);
  return { x: from.x + Math.cos(a) * l, y: from.y + Math.sin(a) * l };
}

function startEnd(surface: Surface, line: LineEl, h: LineHandle): Drag {
  const { editor } = surface;
  const start = h.i === 0;
  const pts = seenPoints(line, resolver(editor.getState()));
  let hold: Hold | null = null;
  return {
    move(e: ToolEvent) {
      const now = editor.getState();
      hold = e.mods.mod ? null : holdAt(now, e.at, surface.px, line.id);
      const next = [...pts];
      const other = pts[start ? 1 : pts.length - 2];
      next[h.i] = hold?.port ?? (e.mods.shift ? stepped(other, e.at) : e.at);
      const free = withPoints(line, next);
      now.put([separate(start ? { ...free, start: hold?.binding ?? null } : { ...free, end: hold?.binding ?? null })]);
      surface.redraw();
    },
    ops: () => holdOps(hold, editor.getState().theme, surface.px),
    cursor: 'grabbing',
  };
}

function startBow(surface: Surface, line: LineEl, from: Pt): Drag {
  const { editor } = surface;
  const resolve = resolver(editor.getState());
  const t = bowPlace(line);
  // Away from the middle a parabola bows less, so the pointer has to count for more.
  const gain = 1 / (4 * t * (1 - t));
  const first = bendTo(line, from, resolve);
  return {
    move(e) {
      const bend = line.bend + (bendTo(line, e.at, resolve) - first) * gain;
      // Close to straight means straight.
      editor.getState().patch([line.id], { bend: Math.abs(bend) < surface.px(5) ? 0 : bend });
      surface.redraw();
    },
    cursor: 'grabbing',
  };
}

function startCorner(surface: Surface, line: LineEl, h: LineHandle): Drag {
  const { editor } = surface;
  const pts = seenPoints(line, resolver(editor.getState()));
  if (h.kind === 'add') pts.splice(h.i, 0, h.at);
  let flat = false;
  return {
    move(e) {
      const next = [...pts];
      const [a, b] = [pts[h.i - 1], pts[h.i + 1]];
      next[h.i] = e.mods.shift ? stepped(a, e.at) : e.at;
      // A corner that is pulled straight disappears when it is let go.
      flat = segmentDistance(e.at.x, e.at.y, a.x, a.y, b.x, b.y) < surface.px(5);
      editor.getState().put([withPoints(line, next)]);
      surface.redraw();
    },
    drop() {
      if (flat) editor.getState().put([withPoints(line, pts.filter((_, i) => i !== h.i))]);
    },
    cursor: 'grabbing',
  };
}

export const startLineHandle = (surface: Surface, line: LineEl, h: LineHandle, from: Pt): Drag =>
  h.kind === 'end' ? startEnd(surface, line, h) : h.kind === 'bow' ? startBow(surface, line, from) : startCorner(surface, line, h);

/** Removes a corner. */
export const withoutCorner = (line: LineEl, i: number, resolve: Resolve) => withPoints(line, seenPoints(line, resolve).filter((_, k) => k !== i));

/* ------------------------------------------------------------------- label */

export function onLabel(line: LineEl, p: Pt, ctx: RenderCtx): boolean {
  const block = textBlock(line, { field: 'label' }, ctx);
  if (!block?.text) return false;
  const c = block.box.x + block.box.w / 2;
  const half = block.layout.w / 2 + 8;
  return boxHit({ x: c - half, y: block.box.y - 4, w: half * 2, h: block.box.h + 8 }, p);
}

/** Slides the label along its line. */
export function startLabel(surface: Surface, line: LineEl): Drag {
  const { editor } = surface;
  return {
    move(e) {
      const { points } = resolveLine(line, resolver(editor.getState()));
      const near = nearestOnPath(e.at, points, false);
      let total = 0;
      let before = 0;
      points.slice(1).forEach((p, i) => {
        if (i === near.i) before = total + Math.hypot(near.pt.x - points[i].x, near.pt.y - points[i].y);
        total += Math.hypot(p.x - points[i].x, p.y - points[i].y);
      });
      const t = total ? before / total : 0.5;
      // The middle pulls a little, because that is where labels usually belong.
      const labelAt = Math.abs(t - 0.5) * total < surface.px(6) ? 0.5 : Math.min(0.97, Math.max(0.03, t));
      editor.getState().patch([line.id], { labelAt });
      surface.redraw();
    },
    cursor: 'grabbing',
  };
}
