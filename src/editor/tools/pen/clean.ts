import { resolveLine } from '@/engine/connect';
import { center, outline, resample, rotate } from '@/engine/geometry';
import { opsFor } from '@/engine/render';
import type { Recognized } from '@/engine/simplify';
import { smooth } from '@/engine/sketch';
import { themed } from '@/engine/theme';
import type { El, LineEl, Op, PenEl, Pt, ShapeEl } from '@/engine/types';
import { makeEl } from '../../actions/make';
import { resizeAbout } from '../../actions/sizing';
import type { Surface } from '../../pointer/surface';
import { holdAt, holdOps, separate, type Hold } from '../bind';
import { withPoints } from '../select/line';
import type { ToolPoint } from '../types';

/** The clean shape or arrow that a stroke turns into when the pen rests at its end. */
export interface Clean {
  el(): El;
  /** The pointer moves on without being lifted: the shape follows its size, the arrow its tip. */
  pull(p: Pt): void;
  ops(): Op[];
  /** True while the ink is still turning into the shape. */
  morphing(now: number): boolean;
}

const MORPH_MS = 150;
const POINTS = 72;
/** A shape is drawn with a finer line than the ink it comes from, like every other shape. */
const lineWidth = (ink: number) => Math.min(8, Math.max(1.4, ink * 0.5));

const inkPath = (pts: number[]): Pt[] => {
  const out: Pt[] = [];
  for (let i = 0; i < pts.length; i += 3) out.push({ x: pts[i], y: pts[i + 1] });
  return out;
};

/** Twice the signed area: tells which way round a loop was drawn. */
const winding = (pts: Pt[]) => pts.reduce((sum, p, i) => sum + p.x * pts[(i + 1) % pts.length].y - pts[(i + 1) % pts.length].x * p.y, 0);

/** The outline started at the point nearest to where the ink begins, going the same way round. */
function matched(ring: Pt[], ink: Pt[]): Pt[] {
  const way = winding(ring) * winding(ink) < 0 ? [...ring].reverse() : ring;
  let first = 0;
  way.forEach((p, i) => {
    if (Math.hypot(p.x - ink[0].x, p.y - ink[0].y) < Math.hypot(way[first].x - ink[0].x, way[first].y - ink[0].y)) first = i;
  });
  return way.map((_, i) => way[(first + i) % way.length]);
}

export function cleanShape(surface: Surface, ink: PenEl, pts: number[], found: Recognized, from: ToolPoint): Clean {
  const { editor } = surface;
  const style = { stroke: ink.stroke, strokeWidth: lineWidth(ink.strokeWidth), fillStyle: 'none' as const };
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const start = performance.now();
  let hold: Hold | null = null;
  let el: ShapeEl | LineEl;
  let pull: (p: Pt) => void;

  if (found.kind === 'shape') {
    const { box, angle, shape } = found;
    const first: ShapeEl = makeEl(editor, 'shape', box, { ...style, kind: shape, angle });
    el = first;
    // Pulls the corner nearest to the pen; the opposite one stays.
    const c = center(box);
    const pen = rotate(from, c, -angle);
    const [fx, fy] = [pen.x < c.x ? 1 : 0, pen.y < c.y ? 1 : 0];
    pull = (p) => {
      const q = rotate(p, c, -angle);
      const w = Math.max(12, box.w + (q.x - pen.x) * (fx ? -1 : 1));
      const h = Math.max(12, box.h + (q.y - pen.y) * (fy ? -1 : 1));
      el = { ...first, ...resizeAbout(box, w, h, fx, fy, angle) };
    };
  } else {
    const { a, b, kind } = found;
    const s = editor.getState();
    const begin = holdAt(s, a, surface.px);
    const base = makeEl(editor, 'line', { x: a.x, y: a.y, w: 0, h: 0 }, {
      ...style, kind: kind === 'arrow' ? 'flow' : 'plain', startHead: 'none', endHead: kind === 'arrow' ? 'arrow' : 'none', routing: 'straight', start: begin?.binding ?? null,
    });
    const to = (p: Pt) => {
      hold = holdAt(editor.getState(), p, surface.px);
      return separate({ ...withPoints(base, [a, hold?.port ?? p]), end: hold?.binding ?? null });
    };
    el = to(b);
    pull = (p) => {
      el = to({ x: b.x + p.x - from.x, y: b.y + p.y - from.y });
    };
  }

  const source = resample(inkPath(pts), POINTS);
  const target = () => {
    if (el.type === 'line') return resample(resolveLine(el, surface.view().resolve).points, POINTS);
    return matched(resample(outline(el), POINTS, true), source);
  };
  const progress = () => (still ? 1 : Math.min(1, (performance.now() - start) / MORPH_MS));
  let settled = false;

  return {
    el: () => el,
    pull(p) {
      // The hand trembles a little while it rests; that is not a wish to resize.
      if (!settled && Math.hypot(p.x - from.x, p.y - from.y) < surface.px(6)) return;
      settled = true;
      pull(p);
    },
    morphing: () => progress() < 1,
    ops() {
      const { theme } = editor.getState();
      const ctx = surface.view();
      const t = progress();
      if (t === 1) return [...turned(el, opsFor(el, ctx)), ...holdOps(hold, theme, surface.px)];
      const k = 1 - (1 - t) ** 3;
      const goal = target();
      const now = source.map((p, i) => ({ x: p.x + (goal[i].x - p.x) * k, y: p.y + (goal[i].y - p.y) * k }));
      const sw = ink.strokeWidth + (style.strokeWidth - ink.strokeWidth) * k;
      return [{ t: 'path', d: smooth(el.type === 'line' ? now : [...now, now[0]]), stroke: themed(ink.stroke, theme), sw, cap: 'round' }];
    },
  };
}

/** Overlay marks are drawn upright, so a turned shape is shown by its exact outline until it is put on the board. */
const turned = (el: ShapeEl | LineEl, ops: Op[]): Op[] =>
  el.type === 'line' || !el.angle ? ops : [{ t: 'path', d: smoothRing(outline(el)), stroke: ops.find((o) => o.t === 'path')?.stroke, sw: el.strokeWidth, cap: 'round' }];

const smoothRing = (pts: Pt[]) => `M${pts.map((p) => `${p.x} ${p.y}`).join(' L')} Z`;
