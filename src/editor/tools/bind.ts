import { bindingAt, portPoints } from '@/engine/connect';
import { center, distanceTo, elBox, growBox, boxHit, inPolygon, outline } from '@/engine/geometry';
import type { Binding, El, LineEl, Op, Pt, Theme } from '@/engine/types';
import { els, type EditorState } from '../store';
import { accent, circlePath, targetOp } from './marks';

/** Attaching the ends of lines to other elements. */

export interface Hold {
  el: El;
  binding: Binding;
  /** The port the end has been pulled to, if any. */
  port: Pt | null;
}

/** CSS pixels: how far outside a shape a line end still finds it, and how strongly its ports pull. */
const REACH = 12;
const PORT = 12;

const canHold = (el: El) => el.type !== 'line' && el.type !== 'pen';

const PORTS: [fx: number, fy: number][] = [[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]];

/** The element a line end at `at` would hold on to: the smallest one around the point. */
export function holdAt(s: EditorState, at: Pt, px: (v: number) => number, skip?: string): Hold | null {
  // Far away a few pixels are a large piece of the board, so shapes do not reach further than this.
  const reach = Math.min(px(REACH), 40);
  let best: { el: El; area: number } | null = null;
  for (const el of els(s)) {
    if (!canHold(el) || el.id === skip || !boxHit(growBox(elBox(el), reach), at)) continue;
    const edge = outline(el);
    const inside = inPolygon(at, edge);
    // Everything in a lane is inside its frame, so a frame only holds lines at its border.
    if ((el.type === 'frame' || !inside) && distanceTo(at, edge, true) > reach) continue;
    const area = el.w * el.h;
    if (!best || area <= best.area) best = { el, area };
  }
  if (!best) return null;
  const { el } = best;
  const near = Math.min(px(PORT), Math.min(el.w, el.h) * 0.3);
  const i = portPoints(el).findIndex((p) => Math.hypot(p.x - at.x, p.y - at.y) <= near);
  if (i < 0) return { el, binding: bindingAt(el, at), port: null };
  const [fx, fy] = PORTS[i];
  return { el, binding: { id: el.id, fx, fy }, port: portPoints(el)[i] };
}

const inMiddle = (b: Binding) => b.fx === 0.5 && b.fy === 0.5;

/**
 * Both ends in one shape: a loop when both hold its outline, otherwise a plain
 * line inside it, which is what people mean when they draw in a large box.
 */
export function separate(line: LineEl): LineEl {
  if (!line.start || !line.end || line.start.id !== line.end.id) return line;
  return inMiddle(line.start) || inMiddle(line.end) ? { ...line, start: null, end: null } : line;
}

/** Highlights the shape an end will hold on to, with its ports. */
export function holdOps(hold: Hold | null, theme: Theme, px: (v: number) => number): Op[] {
  if (!hold) return [];
  const color = accent(theme);
  const small = Math.min(hold.el.w, hold.el.h) < px(56);
  const spots = [...(small ? [] : portPoints(hold.el)), ...(inMiddle(hold.binding) && !hold.port ? [center(hold.el)] : [])];
  return [
    targetOp(hold.el, theme, px),
    ...spots.map((p): Op => {
      const active = hold.port ? p.x === hold.port.x && p.y === hold.port.y : inMiddle(hold.binding) && p === spots[spots.length - 1];
      return { t: 'path', d: circlePath(p, px(active ? 5 : 3)), fill: color, alpha: active ? 1 : 0.55 };
    }),
  ];
}
