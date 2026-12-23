import { center, crossing, inPolygon, nearestOnPath, outline, pointsBox, rotate } from './geometry';
import type { Binding, Box, El, LineEl, Pt, Routing } from './types';

/**
 * Where lines really run. A line stores bindings only; its ends are worked out
 * here every time it is drawn, so moving a box never writes its arrows.
 *
 * Everything is symmetric under mirroring: the route of a mirrored board is the
 * mirrored route. Choices between left and right therefore depend on the line
 * itself (its bend, then the direction of its stored points), never on a fixed side.
 */

export type Resolve = (id: string) => El | undefined;

export interface LineGeom {
  /** The visible ends, after the gap that is left next to a bound shape. */
  a: Pt;
  b: Pt;
  /** Clean SVG path from a to b. */
  d: string;
  /** The same path as a polyline, for hit tests and for the hand-drawn wobble. */
  points: Pt[];
  label: Pt;
  /** Unit vectors that point outwards, in the direction an arrowhead at a or b points. */
  ta: Pt;
  tb: Pt;
}

/** Paper left free between a line and the shape it is bound to. */
const START_GAP = 7;
const END_GAP = 9;
/** Distance an elbow keeps from the boxes it connects. */
const MARGIN = 24;
const CORNER = 12;

/** Control points of one piece: two for a straight line, three or four for a curve. */
type Bezier = Pt[];

const lerp = (a: Pt, b: Pt, t: number): Pt => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
const add = (a: Pt, d: Pt, k: number): Pt => ({ x: a.x + d.x * k, y: a.y + d.y * k });
const dist = (a: Pt, b: Pt) => Math.hypot(b.x - a.x, b.y - a.y);
const unit = (a: Pt, b: Pt): Pt | null => {
  const l = dist(a, b);
  return l > 1e-6 ? { x: (b.x - a.x) / l, y: (b.y - a.y) / l } : null;
};
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/* -------------------------------------------------------------------- ends */

interface End {
  /** Bound point: inside the shape when it floats, next to the outline when it is attached. */
  pt: Pt;
  /** Set when bound. */
  poly: Pt[] | null;
  /** Set when attached to a point of the outline: the way out of the shape. */
  normal: Pt | null;
  gap: number;
}

/** Bound to the inside of a shape, so the end moves along its outline. */
const floats = (end: End) => !!end.poly && !end.normal;

/** Way out of the shape at a point on edge i. A corner points between its two edges. */
function outward(poly: Pt[], i: number, p: Pt): Pt {
  const n = poly.length;
  const edge = (k: number): Pt => unit(poly[k % n], poly[(k + 1) % n]) ?? { x: 0, y: 0 };
  let d = edge(i);
  const [before, after] = [dist(p, poly[i]), dist(p, poly[(i + 1) % n])];
  if (Math.min(before, after) < 0.5) d = add(d, edge(before < after ? i + n - 1 : i + 1), 1);
  // The outline runs clockwise, so the outside is on the left of every edge.
  const l = Math.hypot(d.x, d.y);
  return l ? { x: d.y / l, y: -d.x / l } : { x: 0, y: -1 };
}

const target = (binding: Binding | null, resolve: Resolve): El | undefined => {
  const el = binding ? resolve(binding.id) : undefined;
  return el && !el.deleted && el.type !== 'line' ? el : undefined;
};

function endOf(stored: Pt, binding: Binding | null, el: El | undefined, gap: number): End {
  if (!binding || !el) return { pt: stored, poly: null, normal: null, gap: 0 };
  const poly = outline(el);
  const pt = rotate({ x: el.x + el.w * binding.fx, y: el.y + el.h * binding.fy }, center(el), el.angle);
  const near = nearestOnPath(pt, poly, true);
  const rim = Math.max(4, Math.min(el.w, el.h) * 0.08);
  if (near.d > rim && inPolygon(pt, poly)) return { pt, poly, normal: null, gap };
  const normal = outward(poly, near.i, near.pt);
  return { pt: add(near.pt, normal, gap), poly, normal, gap };
}

/** Left or right, for choices the shapes themselves leave open. */
const sideOf = (line: LineEl): number =>
  Math.sign(line.bend) || Math.sign(line.pts[line.pts.length - 2] - line.pts[0]) || 1;

/* ------------------------------------------------------------------ curves */

function curveThrough(pts: Pt[]): Bezier[] {
  const n = pts.length;
  // Catmull-Rom directions with handles of a third of each piece, which keeps
  // the curve from swinging out where points are unevenly spaced.
  const dir = pts.map((p, i) => (i && i < n - 1 ? unit(pts[i - 1], pts[i + 1]) : null));
  return pts.slice(1).map((b, i) => {
    const a = pts[i];
    const l = dist(a, b) / 3;
    const c1 = dir[i] && add(a, dir[i], l);
    const c2 = dir[i + 1] && add(b, dir[i + 1]!, -l);
    return [a, c1 ?? lerp(a, c2 ?? b, 0.5), c2 ?? lerp(b, c1 ?? a, 0.5), b];
  });
}

/** Line from a shape back to itself: a loop outside the shape. */
function loop(line: LineEl, s: End, e: End): Bezier[] {
  const poly = s.poly!;
  const box = pointsBox(poly);
  const side = sideOf(line);
  const around = poly.reduce((sum, p, i) => sum + dist(p, poly[(i + 1) % poly.length]), 0);
  /** The attachment `by` further along the outline than p. */
  const walk = (p: Pt, by: number, gap: number) => {
    const near = nearestOnPath(p, poly, true);
    let i = near.i;
    let from = near.pt;
    let left = Math.abs(by);
    for (;;) {
      const next = poly[by > 0 ? (i + 1) % poly.length : i];
      const l = dist(from, next);
      if (l >= left) {
        const pt = lerp(from, next, l ? left / l : 0);
        const normal = outward(poly, i, pt);
        return { pt: add(pt, normal, gap), normal };
      }
      left -= l;
      from = next;
      i = (i + (by > 0 ? 1 : -1) + poly.length) % poly.length;
    }
  };
  const spread = Math.min(around * 0.14, 90);
  const above = { x: box.x + box.w / 2, y: box.y - 1 };
  const top = lerp(center(box), above, Math.max(0, ...poly.map((p, i) => crossing(center(box), above, p, poly[(i + 1) % poly.length]) ?? 0)));
  let a = { pt: s.pt, normal: s.normal };
  let b = { pt: e.pt, normal: e.normal };
  if (floats(s) && floats(e)) {
    a = walk(top, (-side * spread) / 2, s.gap);
    b = walk(top, (side * spread) / 2, e.gap);
  } else if (!a.normal) a = walk(e.pt, -side * spread, s.gap);
  else if (!b.normal || dist(s.pt, e.pt) < 14) b = walk(s.pt, side * spread, e.gap);
  const na = a.normal!;
  const nb = b.normal!;
  const reach = Math.max(56, Math.abs(line.bend) * 1.35, dist(a.pt, b.pt) * 0.7);
  const across = unit(a.pt, b.pt) ?? { x: 1, y: 0 };
  if (na.x * nb.x + na.y * nb.y < -0.5) {
    // Opposite sides: go round the shape instead of through it.
    let over = { x: across.y, y: -across.x };
    if (Math.abs(across.x) >= Math.abs(across.y) ? over.y > 0 : over.x * side < 0) over = { x: -over.x, y: -over.y };
    const far = Math.max(...poly.map((p) => (p.x - a.pt.x) * over.x + (p.y - a.pt.y) * over.y));
    const mid = add(lerp(a.pt, b.pt, 0.5), over, far + reach * 0.5);
    const arm = dist(a.pt, b.pt) * 0.35;
    return [
      [a.pt, add(a.pt, na, reach), add(mid, across, -arm), mid],
      [mid, add(mid, across, arm), add(b.pt, nb, reach), b.pt],
    ];
  }
  return [[a.pt, add(add(a.pt, na, reach), across, -reach * 0.35), add(add(b.pt, nb, reach), across, reach * 0.35), b.pt]];
}

/* ------------------------------------------------------------------ elbows */

/** Right, down, left, up. */
const DIRS: Pt[] = [{ x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 }, { x: 0, y: -1 }];

/** Rounding error must not turn one grid line into two with a tiny step between them. */
const snap = (v: number) => Math.round(v * 100) / 100;
const onGrid = (p: Pt): Pt => ({ x: snap(p.x), y: snap(p.y) });

/** Where a route may leave or enter: p on the shape, q on the ring around it. dir -1 = any. */
interface Port {
  p: Pt;
  q: Pt;
  dir: number;
}

/** Direction of a line that is nearly level or upright, otherwise -1. */
function lean(a: Pt, b: Pt): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (Math.abs(dy) < Math.abs(dx) * 0.25) return dx > 0 ? 0 : 2;
  return Math.abs(dx) < Math.abs(dy) * 0.25 ? (dy > 0 ? 1 : 3) : -1;
}

function portsOf(end: End, box: Box, margin: number, gap: number, at: Pt, allowed: number[], toward: Pt | null): Port[] {
  const { poly } = end;
  // A free end keeps the direction of the line, so that a small step comes in the middle and not at the tip.
  if (!poly) return [{ p: at, q: onGrid(at), dir: toward ? lean(at, toward) : -1 }];
  const exit = (p: Pt, dir: number): Port => {
    const d = DIRS[dir];
    const edge = d.x ? { x: d.x > 0 ? box.x + box.w : box.x, y: p.y } : { x: p.x, y: d.y > 0 ? box.y + box.h : box.y };
    return { p, q: onGrid(add(edge, d, Math.max(margin, gap))), dir };
  };
  /** How far the shape reaches from a point in one direction. */
  const reach = (from: Pt, dir: number) => {
    const span = box.w + box.h;
    const far = add(from, DIRS[dir], span);
    return Math.max(0, ...poly.map((p, i) => (crossing(from, far, p, poly[(i + 1) % poly.length]) ?? 0) * span));
  };
  if (end.normal) {
    const { x, y } = end.normal;
    const p = add(end.pt, end.normal, gap - end.gap);
    // Straight out if possible; from inside a notch, whichever way is open.
    // Corners go sideways, so that mirrored boards agree.
    const along = (dir: number) => DIRS[dir].x * x * 1.01 + DIRS[dir].y * y;
    const dirs = [0, 1, 2, 3].sort((a, b) => along(b) - along(a));
    return [exit(p, dirs.find((dir) => !reach(p, dir)) ?? dirs[0])];
  }
  return allowed.map((dir) => {
    // The bend slides the port along its side, which separates parallel lines.
    const from = DIRS[dir].x ? { x: end.pt.x, y: at.y } : { x: at.x, y: end.pt.y };
    return exit(add(from, DIRS[dir], reach(from, dir) + gap), dir);
  });
}

interface RouteOptions {
  margin: number;
  /** Coordinates a middle piece prefers. */
  midX: number | null;
  midY: number | null;
  side: number;
  /** Direction the route already has when it starts, -1 = none. */
  heading: number;
}

/** Cheapest orthogonal route: length plus a price for every turn (Dijkstra on a small grid). */
function search(from: Port[], to: Port[], o: RouteOptions, avoid: Box[]): Pt[] | null {
  const ports = [...from, ...to];
  const lines = (axis: 'x' | 'y', size: 'w' | 'h', mid: number | null) => {
    const v = ports.map((p) => p.q[axis]);
    for (const b of avoid) v.push(b[axis] - o.margin, b[axis] + b[size] + o.margin);
    if (mid !== null) v.push(mid);
    return [...new Set(v.map(snap))].sort((a, b) => a - b);
  };
  const xs = lines('x', 'w', o.midX);
  const ys = lines('y', 'h', o.midY);
  const middle = (xs[0] + xs[xs.length - 1]) / 2;
  const blocked = (x: number, y: number) =>
    avoid.some((b) => x > b.x - o.margin + 0.01 && x < b.x + b.w + o.margin - 0.01 && y > b.y - o.margin + 0.01 && y < b.y + b.h + o.margin - 0.01);
  const key = (x: number, y: number, dir: number) => (y * xs.length + x) * 4 + dir;
  const size = xs.length * ys.length * 4;
  const cost = new Float64Array(size).fill(Infinity);
  const prev = new Int32Array(size).fill(-1);
  const done = new Uint8Array(size);
  const origin = new Map<number, Port>();
  /** Price of running along this grid line; the small parts only settle ties. */
  const turn = (xi: number, yi: number, dir: number) => {
    const vertical = DIRS[dir].y !== 0;
    const at = vertical ? xs[xi] : ys[yi];
    const axis = vertical ? 'x' : 'y';
    const good = at === snap((vertical ? o.midX : o.midY) ?? NaN) || ports.some((p) => snap(p.p[axis]) === at);
    return 40 + (good ? 0 : 3) + (vertical ? ((at - middle) * o.side < 0 ? 0.2 : 0) : at > (ys[0] + ys[ys.length - 1]) / 2 ? 0.2 : 0);
  };
  for (const port of from) {
    const xi = xs.indexOf(port.q.x);
    const yi = ys.indexOf(port.q.y);
    for (let dir = 0; dir < 4; dir++) {
      if (port.dir >= 0 && dir !== port.dir) continue;
      if (o.heading >= 0 && dir === (o.heading + 2) % 4) continue;
      const k = key(xi, yi, dir);
      const c = (DIRS[dir].y ? 0.5 : 0) + (o.heading >= 0 && dir !== o.heading ? 40 : 0) + dist(port.p, port.q);
      if (c < cost[k]) {
        cost[k] = c;
        origin.set(k, port);
      }
    }
  }
  let best = Infinity;
  let last = -1;
  let exit: Port | null = null;
  for (;;) {
    let k = -1;
    for (let i = 0; i < size; i++) if (!done[i] && cost[i] < best && (k < 0 || cost[i] < cost[k])) k = i;
    if (k < 0) break;
    done[k] = 1;
    const dir = k % 4;
    const cell = (k - dir) / 4;
    const xi = cell % xs.length;
    const yi = (cell - xi) / xs.length;
    for (const port of to) {
      if (port.q.x !== xs[xi] || port.q.y !== ys[yi] || dir === port.dir) continue;
      const c = cost[k] + dist(port.p, port.q) + (port.dir >= 0 && dir !== (port.dir + 2) % 4 ? 50 : 0);
      if (c >= best) continue;
      best = c;
      last = k;
      exit = port;
    }
    for (let nd = 0; nd < 4; nd++) {
      if (nd === (dir + 2) % 4) continue;
      const nx = xi + DIRS[nd].x;
      const ny = yi + DIRS[nd].y;
      if (nx < 0 || ny < 0 || nx >= xs.length || ny >= ys.length) continue;
      if (blocked((xs[xi] + xs[nx]) / 2, (ys[yi] + ys[ny]) / 2)) continue;
      const c = cost[k] + Math.abs(xs[nx] - xs[xi]) + Math.abs(ys[ny] - ys[yi]) + (nd === dir ? 0 : turn(xi, yi, nd));
      const nk = key(nx, ny, nd);
      if (c >= cost[nk]) continue;
      cost[nk] = c;
      prev[nk] = k;
    }
  }
  if (!exit) return null;
  const path = [exit.p, exit.q];
  for (; last >= 0; last = prev[last]) {
    const cell = last >> 2;
    path.push({ x: xs[cell % xs.length], y: ys[Math.floor(cell / xs.length)] });
    if (prev[last] < 0) path.push(origin.get(last)!.p);
  }
  return path.reverse();
}

/** Drops points that do not change the direction. */
function straighten(pts: Pt[]): Pt[] {
  const out: Pt[] = [];
  for (const p of pts) {
    if (out.length && dist(out[out.length - 1], p) < 0.01) continue;
    const a = out[out.length - 2];
    const b = out[out.length - 1];
    if (a && Math.abs((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) < 0.01 * dist(a, p)) out.pop();
    out.push(p);
  }
  return out.length > 1 ? out : [pts[0], pts[pts.length - 1]];
}

/** Common coordinate of two ends that may slide along sides of the given sizes, if it is close enough. */
function level(a: number, sizeA: number, b: number, sizeB: number): number | null {
  if (Math.abs(a - b) >= Math.max(Math.min(sizeA, sizeB), sizeA && sizeB ? 0 : sizeA + sizeB) * 0.25) return null;
  return sizeA && sizeB ? (a + b) / 2 : sizeA ? b : a;
}

const FREE: End = { pt: { x: 0, y: 0 }, poly: null, normal: null, gap: 0 };

/** Right-angled route from s to e through the stored middle points. */
function elbow(line: LineEl, s: End, e: End, mids: Pt[], same: boolean): Pt[] {
  const stops = [s.pt, ...mids, e.pt];
  const boxS = pointsBox(s.poly ?? [s.pt]);
  const boxE = pointsBox(e.poly ?? [e.pt]);
  const side = sideOf(line);
  let route: Pt[] = [];
  let heading = -1;
  for (let i = 1; i < stops.length; i++) {
    const first = i === 1;
    const final = i === stops.length - 1;
    const A = first ? boxS : pointsBox([stops[i - 1]]);
    const B = final ? boxE : pointsBox([stops[i]]);
    const gapX = Math.max(B.x - A.x - A.w, A.x - B.x - B.w);
    const gapY = Math.max(B.y - A.y - A.h, A.y - B.y - B.h);
    const room = Math.max(gapX, gapY);
    // Close boxes share the corridor between them instead of taking a detour.
    const margin = Math.min(MARGIN, ...[gapX, gapY].filter((g) => g > 0 && (g === room || g >= 16)).map((g) => g / 2));
    const tight = room > 0 ? Math.min(1, (margin * 0.8) / END_GAP) : 1;
    const dx = stops[i].x - stops[i - 1].x;
    const dy = stops[i].y - stops[i - 1].y;
    const alone = first && final;
    const len = Math.hypot(dx, dy) || 1;
    const slide = (box: Box, pt: Pt): Pt => {
      if (!alone || same) return pt;
      const n = { x: -dy / len, y: dx / len };
      return { x: pt.x + clamp(n.x * line.bend, -box.w * 0.3, box.w * 0.3), y: pt.y + clamp(n.y * line.bend, -box.h * 0.3, box.h * 0.3) };
    };
    let pa = slide(A, stops[i - 1]);
    let pb = slide(B, stops[i]);
    if (!same) {
      // Ends that are almost level get one straight line, not a tiny step.
      const x = level(pa.x, first && floats(s) ? A.w : 0, pb.x, final && floats(e) ? B.w : 0);
      const y = level(pa.y, first && floats(s) ? A.h : 0, pb.y, final && floats(e) ? B.h : 0);
      pa = { x: x ?? pa.x, y: y ?? pa.y };
      pb = { x: x ?? pb.x, y: y ?? pb.y };
    }
    const all = [0, 1, 2, 3];
    const from = portsOf(first ? s : FREE, A, margin, s.gap * tight, pa, same ? [3] : all, alone ? pb : null);
    const to = portsOf(final ? e : FREE, B, margin, e.gap * tight, pb, same ? [side > 0 ? 0 : 2] : all, alone ? pa : null);
    const between = (a: number, aw: number, b: number, bw: number, shift: number): number | null => {
      const lo = Math.min(a + aw, b + bw);
      const hi = Math.max(a, b);
      return hi > lo ? clamp((lo + hi) / 2 + (alone ? shift : 0), Math.min(lo + margin, (lo + hi) / 2), Math.max(hi - margin, (lo + hi) / 2)) : null;
    };
    const options: RouteOptions = {
      margin,
      midX: between(A.x, A.w, B.x, B.w, -line.bend * (Math.sign(dy) || 1)),
      midY: between(A.y, A.h, B.y, B.h, line.bend * (Math.sign(dx) || 1)),
      side,
      heading,
    };
    const avoid = [first && s.poly ? A : null, final && e.poly ? B : null].filter((b) => b !== null);
    // An end that is still inside the other shape, for example while it is being dragged out of it.
    const inside = room <= 0 && avoid.length === 1;
    const leg = (!inside && (search(from, to, options, avoid) ?? search(from, to, options, []))) || [pa, { x: pb.x, y: pa.y }, pb];
    route = [...route, ...leg];
    const q = leg[leg.length - 1];
    const p = [...leg].reverse().find((o) => dist(o, q) > 0.01);
    if (p) heading = Math.abs(q.x - p.x) >= Math.abs(q.y - p.y) ? (q.x > p.x ? 0 : 2) : q.y > p.y ? 1 : 3;
  }
  return straighten(route);
}

/** Straight pieces with softened corners. */
function soften(pts: Pt[]): Bezier[] {
  const out: Bezier[] = [];
  let from = pts[0];
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i];
    const r = Math.min(CORNER, dist(pts[i - 1], p) / 2, dist(p, pts[i + 1]) / 2);
    const enter = add(p, unit(p, pts[i - 1]) ?? { x: 0, y: 0 }, r);
    const leave = add(p, unit(p, pts[i + 1]) ?? { x: 0, y: 0 }, r);
    out.push([from, enter], [enter, p, leave]);
    from = leave;
  }
  out.push([from, pts[pts.length - 1]]);
  return out;
}

/* ------------------------------------------------------------------- paths */

/** A point on the path: how far along it is, and where that is in its piece. */
interface Sample {
  p: Pt;
  s: number;
  i: number;
  t: number;
}

/** Part of a Bezier curve between two parameters, by blossoming. */
function part(c: Bezier, t0: number, t1: number): Bezier {
  return c.map((_, k) => {
    let pts = c;
    for (let j = 1; j < c.length; j++) pts = pts.slice(1).map((p, i) => lerp(pts[i], p, j <= k ? t1 : t0));
    return pts[0];
  });
}

function flatten(path: Bezier[]): Sample[] {
  const out: Sample[] = [{ p: path[0][0], s: 0, i: 0, t: 0 }];
  path.forEach((c, i) => {
    const hull = c.reduce((sum, p, k) => (k ? sum + dist(c[k - 1], p) : 0), 0);
    const n = c.length === 2 ? 1 : clamp(Math.ceil(hull / 10), 4, 48);
    for (let k = 1; k <= n; k++) {
      const p = part(c, 0, k / n)[c.length - 1];
      const last = out[out.length - 1];
      out.push({ p, s: last.s + dist(last.p, p), i, t: k / n });
    }
  });
  return out;
}

function at(all: Sample[], s: number): Sample {
  const k = Math.max(1, all.findIndex((o) => o.s >= s - 1e-9));
  const a = all[k - 1];
  const b = all[k];
  const u = b.s > a.s ? clamp((s - a.s) / (b.s - a.s), 0, 1) : 0;
  const t0 = a.i === b.i ? a.t : 0;
  return { p: lerp(a.p, b.p, u), s, i: b.i, t: t0 + (b.t - t0) * u };
}

/** Distance along the path at which it first crosses the outline, or null. */
function leaves(all: Sample[], poly: Pt[]): number | null {
  for (let k = 1; k < all.length; k++) {
    const a = all[k - 1];
    const b = all[k];
    let first = Infinity;
    poly.forEach((p, i) => {
      const t = crossing(a.p, b.p, p, poly[(i + 1) % poly.length]);
      if (t !== null && t < first) first = t;
    });
    if (first <= 1) return a.s + (b.s - a.s) * first;
  }
  return null;
}

/** Hides what lies under the shapes and leaves a little paper next to them. */
function trim(path: Bezier[], s: End, e: End): Bezier[] {
  const all = flatten(path);
  const total = all[all.length - 1].s;
  const outOf = (end: End, walk: Sample[], never: number) => (floats(end) ? (leaves(walk, end.poly!) ?? never) : total - never);
  let from = outOf(s, all, total);
  let to = outOf(e, [...all].reverse(), 0);
  const room = to - from;
  if (room > 0) {
    const k = Math.min(1, room / 32);
    if (from) from += s.gap * k;
    if (to < total) to -= e.gap * k;
  } else {
    // Overlapping shapes: start inside, and stop at the other outline if there is one on the way.
    from = 0;
    to = to > CORNER ? to - e.gap * Math.min(1, to / 32) : total;
  }
  const a = at(all, from);
  const b = at(all, to);
  return path.slice(a.i, b.i + 1).map((c, k, kept) => part(c, k ? 0 : a.t, k < kept.length - 1 ? 1 : b.t));
}

const num = (v: number) => String(Math.round(v * 100) / 100);
const toSvg = (path: Bezier[]) =>
  `M${num(path[0][0].x)} ${num(path[0][0].y)}` +
  path.map((c) => ` ${'LQC'[c.length - 2]}${c.slice(1).map((p) => `${num(p.x)} ${num(p.y)}`).join(' ')}`).join('');

/* ------------------------------------------------------------------- lines */

interface Run {
  geom: LineGeom;
  /** Middle points and routing that keep the same path once the ends are free. */
  mids: Pt[];
  routing: Routing;
}

function storedPoints(line: LineEl): Pt[] {
  const pts = Array.from({ length: Math.floor(line.pts.length / 2) }, (_, i) => ({ x: line.x + line.pts[i * 2], y: line.y + line.pts[i * 2 + 1] }));
  while (pts.length < 2) pts.push(pts[0] ?? { x: line.x, y: line.y });
  return pts;
}

/** Straight lines between the same two shapes move apart sideways by their bend. */
function slideApart(line: LineEl, s: End, e: End) {
  const d = unit(s.pt, e.pt);
  if (!d || !line.bend) return;
  const floating = [s, e].filter(floats);
  const limit = Math.min(...floating.map((o) => {
    const b = pointsBox(o.poly!);
    return Math.min(b.w, b.h) * 0.3;
  }));
  const by = clamp(line.bend, -limit, limit);
  for (const o of floating) o.pt = add(o.pt, { x: -d.y, y: d.x }, by);
}

function endsOf(line: LineEl, startEl: El | undefined, endEl: El | undefined): { s: End; e: End; mids: Pt[] } {
  const stored = storedPoints(line);
  return {
    s: endOf(stored[0], line.start, startEl, START_GAP),
    e: endOf(stored[stored.length - 1], line.end, endEl, END_GAP),
    mids: stored.slice(1, -1),
  };
}

function run(line: LineEl, startEl: El | undefined, endEl: El | undefined): Run {
  const { s, e, mids: stored } = endsOf(line, startEl, endEl);
  let mids = stored;
  const same = !!startEl && startEl === endEl && !mids.length;
  let path: Bezier[];
  let { routing } = line;
  if (routing === 'elbow') {
    const route = elbow(line, s, e, mids, same);
    path = soften(route);
    mids = route.slice(1, -1);
  } else if (same) {
    path = loop(line, s, e);
    routing = 'curve';
    const all = flatten(path);
    mids = [0.25, 0.5, 0.75].map((k) => at(all, all[all.length - 1].s * k).p);
  } else if (mids.length || routing === 'straight') {
    if (!mids.length) slideApart(line, s, e);
    const pts = [s.pt, ...mids, e.pt];
    path = trim(routing === 'curve' ? curveThrough(pts) : pts.slice(1).map((p, i) => [pts[i], p]), s, e);
    // Points that lie under a shape are gone.
    mids = path.slice(1).map((c) => c[0]);
  } else {
    const n = unit(s.pt, e.pt) ?? { x: 0, y: 0 };
    // The control point sits twice as far out as the middle of the curve.
    const c = add(lerp(s.pt, e.pt, 0.5), { x: -n.y, y: n.x }, line.bend * 2);
    path = trim(line.bend ? [[s.pt, c, e.pt]] : [[s.pt, e.pt]], s, e);
  }
  const all = flatten(path);
  const total = all[all.length - 1].s;
  const a = all[0].p;
  const b = all[all.length - 1].p;
  const back = Math.min(10, total / 2);
  return {
    mids,
    routing,
    geom: {
      a,
      b,
      d: toSvg(path),
      points: all.map((o) => o.p),
      label: at(all, total * clamp(line.labelAt, 0, 1)).p,
      ta: unit(at(all, back).p, a) ?? { x: 0, y: -1 },
      tb: unit(at(all, total - back).p, b) ?? { x: 0, y: 1 },
    },
  };
}

const cache = new WeakMap<LineEl, { start?: El; end?: El; run: Run }>();

/** Elements are immutable, so a route stays valid until the line or one of its shapes is replaced. */
function cachedRun(line: LineEl, resolve: Resolve): Run {
  const start = target(line.start, resolve);
  const end = target(line.end, resolve);
  const hit = cache.get(line);
  if (hit && hit.start === start && hit.end === end) return hit.run;
  const fresh = run(line, start, end);
  cache.set(line, { start, end, run: fresh });
  return fresh;
}

/**
 * The line as it is drawn. A binding whose element is gone falls back to the
 * stored point. The middle of a two-point curve lies `bend` units to the right
 * of the straight line between its bound points, seen in the direction of travel.
 */
export const resolveLine = (line: LineEl, resolve: Resolve): LineGeom => cachedRun(line, resolve).geom;

/** The bend that takes the middle of a two-point line to pt, for dragging it with the pointer. */
export function bendTo(line: LineEl, pt: Pt, resolve: Resolve): number {
  const { s, e } = endsOf(line, target(line.start, resolve), target(line.end, resolve));
  const d = unit(s.pt, e.pt);
  const mid = lerp(s.pt, e.pt, 0.5);
  return d ? (pt.y - mid.y) * d.x - (pt.x - mid.x) * d.y : 0;
}

/**
 * Writes the drawn ends into the line itself, so it keeps its place and shape
 * when it is no longer bound. The bindings are left for the caller to clear;
 * `gone` tells which ones that will be, all of them by default.
 */
export function bakeLine(line: LineEl, resolve: Resolve, gone: (id: string) => boolean = () => true): LineEl {
  const start = target(line.start, resolve);
  const end = target(line.end, resolve);
  if (!start && !end) return line;
  const { geom, mids, routing } = cachedRun(line, resolve);
  const pts = [geom.a, ...mids, geom.b];
  const box = pointsBox(pts);
  let bend = line.bend;
  if (routing === 'curve' && !mids.length) {
    // A freed end keeps only the visible part of the curve, and a shorter part
    // of a parabola bows less, by the square of its share.
    const { s, e } = endsOf(line, start, end);
    const d = unit(s.pt, e.pt) ?? { x: 0, y: 0 };
    const share = (p: Pt) => ((p.x - s.pt.x) * d.x + (p.y - s.pt.y) * d.y) / (dist(s.pt, e.pt) || 1);
    const from = start && gone(start.id) ? share(geom.a) : 0;
    const to = end && gone(end.id) ? share(geom.b) : 1;
    bend *= (to - from) ** 2;
  }
  return {
    ...line,
    x: box.x,
    y: box.y,
    w: box.w,
    h: box.h,
    pts: pts.flatMap((p) => [p.x - box.x, p.y - box.y]),
    routing,
    bend,
  };
}

/* ---------------------------------------------------------------- bindings */

/** Attachment for a line dropped at pt: the middle of a shape, or the nearest point of its outline. */
export function bindingAt(el: El, pt: Pt): Binding {
  const c = center(el);
  const p = rotate(pt, c, -el.angle);
  if (Math.abs(p.x - c.x) <= el.w / 4 && Math.abs(p.y - c.y) <= el.h / 4) return { id: el.id, fx: 0.5, fy: 0.5 };
  const { pt: q } = nearestOnPath(p, outline({ ...el, angle: 0 }), true);
  return {
    id: el.id,
    fx: el.w ? clamp((q.x - el.x) / el.w, 0, 1) : 0.5,
    fy: el.h ? clamp((q.y - el.y) / el.h, 0, 1) : 0.5,
  };
}

/** The four side middles, rotated with the element: top, right, bottom, left. */
export function portPoints(el: El): Pt[] {
  const c = center(el);
  return [
    { x: c.x, y: el.y },
    { x: el.x + el.w, y: c.y },
    { x: c.x, y: el.y + el.h },
    { x: el.x, y: c.y },
  ].map((p) => rotate(p, c, el.angle));
}
