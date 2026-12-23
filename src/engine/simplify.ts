import { center, distanceTo, pointsBox, resample, rotate, segmentDistance, shapeOutline } from './geometry';
import type { Box, Pt, ShapeKind } from './types';

/**
 * Freehand strokes. Input and output are flat, like PenEl.pts: x, y, pressure,
 * x, y, pressure…
 */

/** Limit of the element model. */
const MAX_POINTS = 2000;

const dist = (a: Pt, b: Pt) => Math.hypot(b.x - a.x, b.y - a.y);

/* --------------------------------------------------------------- reduction */

interface Sample extends Pt {
  p: number;
}

function samples(flat: number[]): Sample[] {
  const out: Sample[] = [];
  for (let i = 0; i + 2 < flat.length; i += 3) {
    const s = { x: flat[i], y: flat[i + 1], p: flat[i + 2] };
    const last = out[out.length - 1];
    if (last && dist(last, s) < 0.05) last.p = Math.max(last.p, s.p);
    else out.push(s);
  }
  return out;
}

/** Averages each point with its neighbours, except at corners, which are meant. */
function smooth(pts: Sample[]): Sample[] {
  return pts.map((b, i) => {
    const a = pts[i - 1];
    const c = pts[i + 1];
    if (!a || !c) return b;
    const turn = ((b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y)) / (dist(a, b) * dist(b, c));
    const p = (a.p + 2 * b.p + c.p) / 4;
    return turn < 0.5 ? { ...b, p } : { x: (a.x + 2 * b.x + c.x) / 4, y: (a.y + 2 * b.y + c.y) / 4, p };
  });
}

/**
 * Ramer-Douglas-Peucker that also watches the pressure and keeps a point at
 * least every `gap` units, because strokes are drawn as curves through their points.
 */
function reduce(pts: Sample[], tol: number, gap: number): Sample[] {
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const work: [number, number][] = [[0, pts.length - 1]];
  for (let span = work.pop(); span; span = work.pop()) {
    const [i, j] = span;
    if (j - i < 2) continue;
    const a = pts[i];
    const b = pts[j];
    const len = dist(a, b);
    let worst = 1;
    let at = -1;
    for (let k = i + 1; k < j; k++) {
      const q = pts[k];
      const t = len ? Math.min(1, dist(a, q) / len) : 0;
      const off = Math.max(segmentDistance(q.x, q.y, a.x, a.y, b.x, b.y) / tol, Math.abs(q.p - (a.p + (b.p - a.p) * t)) / 0.08);
      if (off > worst) {
        worst = off;
        at = k;
      }
    }
    if (at < 0 && len > gap) at = (i + j) >> 1;
    if (at < 0) continue;
    keep[at] = 1;
    work.push([i, at], [at, j]);
  }
  return pts.filter((_, i) => keep[i]);
}

/**
 * A mouse always reports the same pressure, so the renderer makes fast strokes
 * thin and slow ones thick, reading the speed from the spacing of the points.
 * Dropping points would change that and the stroke would jump when the button
 * is released. The speed is therefore written down as pressure first, with the
 * formula of perfect-freehand for the nib that render/pen.ts uses.
 */
function pressFromSpeed(pts: Sample[], width: number): Sample[] {
  if (pts.some((s) => s.p !== pts[0].p)) return pts;
  const size = width * 1.25;
  let { p } = pts[0];
  const next = (i: number) => {
    const speed = Math.min(1, i ? dist(pts[i - 1], pts[i]) / size : 0);
    return p + (1 - speed - p) * speed * 0.275;
  };
  for (let i = 0; i < Math.min(10, pts.length); i++) p = (p + next(i)) / 2;
  return pts.map((s, i) => ({ ...s, p: Math.max(0.01, (p = next(i))) }));
}

const r2 = (v: number) => Math.round(v * 100) / 100;

/**
 * Lightly smooths a finished stroke and drops the points nobody can see.
 * `tolerance` is the allowed error in world units: pass less when zoomed in.
 * `width` is the stroke width, which matters for a mouse only.
 */
export function streamline(pts: number[], tolerance = 0.4, width = 4): number[] {
  const raw = samples(pts);
  if (raw.length < 3) return raw.flatMap((s) => [r2(s.x), r2(s.y), r2(s.p)]);
  const soft = smooth(pressFromSpeed(raw, width));
  let out = reduce(soft, tolerance, 14);
  for (let k = 1.6; out.length > MAX_POINTS; k *= 1.6) out = reduce(soft, tolerance * k, 14 * k);
  return out.flatMap((s) => [r2(s.x), r2(s.y), r2(s.p)]);
}

/* ------------------------------------------------------------- recognition */

export type Recognized =
  | { kind: 'line' | 'arrow'; a: Pt; b: Pt }
  | { kind: 'shape'; shape: ShapeKind; box: Box; angle: number };

const N = 64;
const DEG = Math.PI / 180;

function pathLength(pts: Pt[]): number {
  let sum = 0;
  for (let i = 1; i < pts.length; i++) sum += dist(pts[i - 1], pts[i]);
  return sum;
}

/** Largest distance from the straight line between the two ends. */
function bulge(pts: Pt[]): number {
  const a = pts[0];
  const b = pts[pts.length - 1];
  return Math.max(...pts.map((p) => segmentDistance(p.x, p.y, a.x, a.y, b.x, b.y)));
}

const straight = (pts: Pt[], bow: number) => bulge(pts) < dist(pts[0], pts[pts.length - 1]) * bow;

/**
 * One-stroke arrow: a shaft, then both barbs. The pen may go back to the tip
 * between the barbs or cut across, and may close the head.
 */
function arrow(pts: Pt[]): { a: Pt; b: Pt } | null {
  const a = pts[0];
  const far = Math.max(...pts.map((p) => dist(a, p)));
  const at = pts.findIndex((p) => dist(a, p) > far * 0.97);
  // The tip is the farthest point near the first time the pen gets there.
  let tip = at;
  while (tip + 1 < pts.length && dist(a, pts[tip + 1]) > dist(a, pts[tip])) tip++;
  const b = pts[tip];
  const shaft = pts.slice(0, tip + 1);
  const head = pts.slice(tip);
  const len = dist(a, b);
  if (head.length < 4 || shaft.length < 4 || len < 24 || !straight(shaft, 0.12) || pathLength(shaft) > len * 1.12) return null;
  const ux = (b.x - a.x) / len;
  const uy = (b.y - a.y) / len;
  const local = head.map((p) => ({ x: (p.x - b.x) * ux + (p.y - b.y) * uy, y: (p.y - b.y) * ux - (p.x - b.x) * uy }));
  const barb = (sign: number) => local.reduce((best, p, i) => (p.y * sign > local[best].y * sign ? i : best), 0);
  const [i, j] = [barb(1), barb(-1)].sort((p, q) => p - q);
  const [p, q] = [local[i], local[j]];
  if (!i || p.y * q.y >= 0) return null;
  const [lp, lq] = [Math.hypot(p.x, p.y), Math.hypot(q.x, q.y)];
  const size = Math.max(lp, lq);
  if (Math.min(lp, lq) < size * 0.5 || size < len * 0.08 || size > len * 0.5) return null;
  // Both barbs lean back at 12 to 75 degrees from the shaft, and about equally:
  // that tells an arrow from a hastily written "la" in Arabic.
  const [tp, tq] = [p, q].map((o) => Math.atan2(Math.abs(o.y), -o.x) / DEG);
  if (Math.min(tp, tq) < 12 || Math.max(tp, tq) > 75 || Math.abs(tp - tq) > 34) return null;
  const drawn = pathLength(head);
  const plans = [lp * 2 + lq, lp + dist(p, q), lp + dist(p, q) + lq];
  return plans.some((l) => drawn > l * 0.85 && drawn < l * 1.2) ? { a, b } : null;
}

/** Cuts the overshoot where a closed stroke meets its own beginning; null when it stays open. */
function closeLoop(pts: Pt[]): Pt[] | null {
  const reach = Math.floor(pts.length * 0.12);
  const length = pathLength(pts);
  let best = Infinity;
  let cut = pts;
  for (let i = 0; i <= reach; i++) {
    for (let j = pts.length - 1 - reach; j < pts.length; j++) {
      const trimmed = i + (pts.length - 1 - j);
      const d = dist(pts[i], pts[j]) + (trimmed / pts.length) * length * 0.12;
      if (d < best) {
        best = d;
        cut = pts.slice(i, j + 1);
      }
    }
  }
  return dist(cut[0], cut[cut.length - 1]) < length * 0.1 ? resample(cut, N, true) : null;
}

/** How often the loop runs round its middle, and how much of it runs backwards. */
function winding(loop: Pt[]): { turns: number; back: number } {
  const c = center(pointsBox(loop));
  let sum = 0;
  let total = 0;
  loop.forEach((p, i) => {
    const q = loop[(i + 1) % loop.length];
    const d = Math.atan2((p.x - c.x) * (q.y - c.y) - (p.y - c.y) * (q.x - c.x), (p.x - c.x) * (q.x - c.x) + (p.y - c.y) * (q.y - c.y));
    sum += d;
    total += Math.abs(d);
  });
  return { turns: Math.round(Math.abs(sum) / (Math.PI * 2)), back: (total - Math.abs(sum)) / 2 / total };
}

interface Fit {
  shape: ShapeKind;
  /** Mean distance between the stroke and the ideal shape, as a share of its size. */
  error: number;
  /** Largest distance: one bump too many makes another shape. */
  worst: number;
  box: Box;
  angle: number;
}

/** Mean distance between two closed paths, both ways, so that nothing may be missing or extra. */
function gapBetween(a: Pt[], b: Pt[]): Pick<Fit, 'error' | 'worst'> {
  const off = [...a.map((p) => distanceTo(p, b, true)), ...resample(b, N, true).map((p) => distanceTo(p, a, true))];
  return { error: off.reduce((s, d) => s + d, 0) / off.length, worst: Math.max(...off) };
}

/** The box that contains the loop once it is turned back by `angle`, in place. */
function boxAt(loop: Pt[], angle: number): { local: Pt[]; inner: Box; box: Box } {
  const c = center(pointsBox(loop));
  const local = loop.map((p) => rotate(p, c, -angle));
  const inner = pointsBox(local);
  const m = rotate(center(inner), c, angle);
  return { local, inner, box: { x: m.x - inner.w / 2, y: m.y - inner.h / 2, w: inner.w, h: inner.h } };
}

/** Compares the loop with an ideal outline given in the unit square. */
function fit(shape: ShapeKind, loop: Pt[], angle: number, ideal = shapeOutline(shape, 1, 1)): Fit {
  const { local, inner, box } = boxAt(loop, angle);
  const unit = local.map((p) => ({ x: (p.x - inner.x) / (inner.w || 1), y: (p.y - inner.y) / (inner.h || 1) }));
  return { shape, angle, box, ...gapBetween(unit, ideal) };
}

const score = (f: Fit) => f.error + f.worst / 4;
const best = (fits: Fit[]): Fit => fits.reduce((a, b) => (score(b) < score(a) ? b : a));
const angles = (from: number, to: number, step: number) =>
  Array.from({ length: Math.round((to - from) / step) + 1 }, (_, i) => (from + i * step) * DEG);

/** People rarely mean a small tilt, so it becomes none. */
const settle = (f: Fit, degrees: number): Fit => (Math.abs(f.angle) < degrees * DEG ? { ...f, angle: 0 } : f);

/** A shape that is only ever drawn upright, give or take an unsteady hand. */
const upright = (shape: ShapeKind, loop: Pt[]): Fit => settle(best(angles(-8, 8, 4).map((a) => fit(shape, loop, a))), 90);

function rectangle(loop: Pt[]): Fit {
  const area = (a: number) => {
    const { inner } = boxAt(loop, a);
    return inner.w * inner.h;
  };
  const angle = angles(-44, 45, 1).reduce((a, b) => (area(b) < area(a) ? b : a));
  const f = settle(fit('rect', loop, angle), 10);
  // A square standing on its corner is a diamond.
  return Math.abs(f.angle) > 30 * DEG ? { ...f, error: f.error * 1.5, worst: f.worst * 1.5 } : f;
}

function ellipse(loop: Pt[]): Fit {
  const c = center(pointsBox(loop));
  let xx = 0, yy = 0, xy = 0;
  for (const p of loop) {
    xx += (p.x - c.x) ** 2;
    yy += (p.y - c.y) ** 2;
    xy += (p.x - c.x) * (p.y - c.y);
  }
  let angle = Math.atan2(2 * xy, xx - yy) / 2;
  // Nearly round, or upright: the axes of the page are close enough.
  if (Math.abs(angle) > 45 * DEG) angle -= Math.sign(angle) * 90 * DEG;
  const level = fit('ellipse', loop, 0);
  const tilted = fit('ellipse', loop, angle);
  return Math.abs(angle) > 12 * DEG && tilted.error < level.error * 0.75 ? tilted : level;
}

/** The largest triangle in the loop; its corners are where the pen turned. */
function triangle(loop: Pt[]): Fit | null {
  const area = (a: Pt, b: Pt, c: Pt) => Math.abs((b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y));
  let most = 0;
  let corners: Pt[] = [];
  for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) for (let k = j + 1; k < N; k++) {
    const s = area(loop[i], loop[j], loop[k]);
    if (s > most) {
      most = s;
      corners = [loop[i], loop[j], loop[k]];
    }
  }
  if (!most) return null;
  const sides = corners.map((apex, i) => {
    const [p, q] = [corners[(i + 1) % 3], corners[(i + 2) % 3]];
    // Direction of the base that puts the apex above it.
    let base = Math.atan2(q.y - p.y, q.x - p.x);
    if ((apex.x - p.x) * Math.sin(base) - (apex.y - p.y) * Math.cos(base) < 0) base += Math.PI;
    base = Math.atan2(Math.sin(base), Math.cos(base));
    const along = ((apex.x - p.x) * (q.x - p.x) + (apex.y - p.y) * (q.y - p.y)) / dist(p, q) ** 2;
    const tilt = Math.min(Math.abs(base), Math.PI - Math.abs(base));
    return { base, level: tilt < 14 * DEG, lean: Math.abs(along - 0.5) };
  });
  const side = sides.reduce((a, b) => ((b.level ? b.lean : b.lean + 1) < (a.level ? a.lean : a.lean + 1) ? b : a));
  if (side.lean > 0.75) return null;
  const angle = side.level ? (Math.abs(side.base) < Math.PI / 2 ? 0 : Math.PI) : side.base;
  const { box } = boxAt(corners, angle);
  // Judged against its own corners: the element is symmetric, drawings seldom are.
  const b = pointsBox(corners);
  const unit = (p: Pt): Pt => ({ x: (p.x - b.x) / b.w, y: (p.y - b.y) / b.h });
  return { shape: 'triangle', angle, box, ...gapBetween(loop.map(unit), corners.map(unit)) };
}

/** Drawn as ten sides, or in one go as five crossing lines, which runs round twice. */
function star(loop: Pt[], crossed: boolean): Fit {
  const outline = shapeOutline('star', 1, 1);
  const ideal = crossed ? [0, 4, 8, 2, 6].map((i) => outline[i]) : outline;
  return settle(best(angles(-36, 30, 6).map((a) => fit('star', loop, a, ideal))), 14);
}

/**
 * Highest accepted mean and largest distance, a little above what unsteady
 * hands produce (tests/unit/simplify.test.ts). Smooth blobs come closest to
 * ellipses, so those are judged most strictly.
 */
const LIMITS: Partial<Record<ShapeKind, [error: number, worst: number]>> = {
  rect: [0.05, 0.18],
  ellipse: [0.036, 0.125],
  diamond: [0.046, 0.125],
  triangle: [0.053, 0.135],
  star: [0.062, 0.2],
  heart: [0.042, 0.14],
};

/**
 * Turns a clearly drawn stroke into the shape, line or arrow it stands for.
 * Works by comparing with the ideal shape, so writing and scribbles give null.
 */
export function recognize(flat: number[]): Recognized | null {
  const raw = smooth(smooth(samples(flat)));
  if (raw.length < 2) return null;
  const size = pointsBox(raw);
  if (Math.hypot(size.w, size.h) < 24) return null;
  const pts = resample(raw, N);
  const [a, b] = [pts[0], pts[N - 1]];
  if (straight(pts, 0.085) && pathLength(pts) < dist(a, b) * 1.12) return { kind: 'line', a, b };
  const pointed = arrow(resample(raw, N * 2));
  if (pointed) return { kind: 'arrow', ...pointed };

  const loop = closeLoop(resample(raw, N * 2));
  // Very flat loops are written, not drawn.
  if (!loop || Math.min(size.w, size.h) < Math.max(size.w, size.h) * 0.12) return null;
  const { turns, back } = winding(loop);
  if (back > 0.06) return null;
  const fits: (Fit | null)[] =
    turns === 2
      ? [star(loop, true)]
      : turns === 1
        ? [rectangle(loop), ellipse(loop), upright('diamond', loop), triangle(loop), star(loop, false), upright('heart', loop)]
        : [];
  const found = fits.filter((f) => f !== null);
  if (!found.length) return null;
  const { shape, box, angle, error, worst } = best(found);
  const [maxError, maxWorst] = LIMITS[shape] ?? [0, 0];
  return error < maxError && worst < maxWorst ? { kind: 'shape', shape, box, angle } : null;
}
