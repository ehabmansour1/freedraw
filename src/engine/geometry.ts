import { resolveLine, type LineGeom, type Resolve } from './connect';
import type { Box, El, FrameEl, LineEl, Pt, ShapeEl, ShapeKind } from './types';

/**
 * Bounds, outlines and hit tests. World units, y grows downwards, and every
 * outline runs clockwise on screen, so the outside is on the left of each edge.
 */

/* ------------------------------------------------------------ points, boxes */

/** Turns a point clockwise around c. */
export function rotate(p: Pt, c: Pt, angle: number): Pt {
  if (!angle) return p;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const dx = p.x - c.x;
  const dy = p.y - c.y;
  return { x: c.x + dx * cos - dy * sin, y: c.y + dx * sin + dy * cos };
}

export const center = (b: Box): Pt => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });

const sized = (o: Pt | Box): Box => ('w' in o ? o : { x: o.x, y: o.y, w: 0, h: 0 });

/** True when two boxes touch. A point counts as an empty box. */
export function boxHit(box: Box, other: Box | Pt): boolean {
  const o = sized(other);
  return o.x <= box.x + box.w && o.x + o.w >= box.x && o.y <= box.y + box.h && o.y + o.h >= box.y;
}

/** True when `inner` (a box or a point) lies completely inside `outer`. */
export function boxContains(outer: Box, inner: Box | Pt): boolean {
  const i = sized(inner);
  return i.x >= outer.x && i.y >= outer.y && i.x + i.w <= outer.x + outer.w && i.y + i.h <= outer.y + outer.h;
}

/** Smallest box around one or more boxes. */
export function unionBox(first: Box, ...rest: Box[]): Box {
  let { x, y } = first;
  let r = x + first.w;
  let b = y + first.h;
  for (const o of rest) {
    x = Math.min(x, o.x);
    y = Math.min(y, o.y);
    r = Math.max(r, o.x + o.w);
    b = Math.max(b, o.y + o.h);
  }
  return { x, y, w: r - x, h: b - y };
}

export const growBox = (b: Box, by: number): Box => ({ x: b.x - by, y: b.y - by, w: b.w + by * 2, h: b.h + by * 2 });

/** Smallest box around points. */
export function pointsBox(pts: Pt[]): Box {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of pts) {
    if (p.x < x0) x0 = p.x;
    if (p.x > x1) x1 = p.x;
    if (p.y < y0) y0 = p.y;
    if (p.y > y1) y1 = p.y;
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/* ------------------------------------------------------------------- paths */

/** Nearest point of a segment. */
function nearestOnSegment(p: Pt, a: Pt, b: Pt): Pt {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = dx * dx + dy * dy;
  const t = len ? Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len)) : 0;
  return { x: a.x + dx * t, y: a.y + dy * t };
}

/** Nearest point of a polyline, with the index of the segment it lies on. */
export function nearestOnPath(p: Pt, pts: Pt[], closed: boolean): { pt: Pt; d: number; i: number } {
  let best = { pt: pts[0], d: Math.hypot(p.x - pts[0].x, p.y - pts[0].y), i: 0 };
  const n = closed ? pts.length : pts.length - 1;
  for (let i = 0; i < n; i++) {
    const pt = nearestOnSegment(p, pts[i], pts[(i + 1) % pts.length]);
    const d = Math.hypot(p.x - pt.x, p.y - pt.y);
    if (d < best.d) best = { pt, d, i };
  }
  return best;
}

/** Distance to a segment. Plain numbers, because hit tests call it for every point of every stroke. */
export function segmentDistance(x: number, y: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len = dx * dx + dy * dy;
  const t = len ? Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / len)) : 0;
  return Math.hypot(ax + dx * t - x, ay + dy * t - y);
}

/** Distance to a polyline. */
export function distanceTo(p: Pt, pts: Pt[], closed: boolean): number {
  let best = Math.hypot(p.x - pts[0].x, p.y - pts[0].y);
  for (let i = closed ? 0 : 1, j = closed ? pts.length - 1 : 0; i < pts.length; j = i++) {
    best = Math.min(best, segmentDistance(p.x, p.y, pts[j].x, pts[j].y, pts[i].x, pts[i].y));
  }
  return best;
}

export function inPolygon(p: Pt, poly: Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Where a-b crosses c-d, as a fraction of a-b, or null. */
export function crossing(a: Pt, b: Pt, c: Pt, d: Pt): number | null {
  const rx = b.x - a.x, ry = b.y - a.y, sx = d.x - c.x, sy = d.y - c.y;
  const den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-12) return null;
  const t = ((c.x - a.x) * sy - (c.y - a.y) * sx) / den;
  const u = ((c.x - a.x) * ry - (c.y - a.y) * rx) / den;
  return t >= 0 && t <= 1 && u >= -1e-9 && u <= 1 + 1e-9 ? t : null;
}

function segmentNearPath(a: Pt, b: Pt, pts: Pt[], closed: boolean, tol: number): boolean {
  if (distanceTo(a, pts, closed) <= tol || distanceTo(b, pts, closed) <= tol) return true;
  for (let i = 0, n = closed ? pts.length : pts.length - 1; i < n; i++) {
    const c = pts[i];
    const d = pts[(i + 1) % pts.length];
    if (crossing(a, b, c, d) !== null || segmentDistance(c.x, c.y, a.x, a.y, b.x, b.y) <= tol) return true;
  }
  return false;
}

/* ---------------------------------------------------------------- outlines */

/** Part of an ellipse, clockwise, both ends included. Angles in turns, 0 = right. */
function arc(cx: number, cy: number, rx: number, ry: number, from: number, to: number, steps: number): Pt[] {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const a = (from + ((to - from) * i) / steps) * Math.PI * 2;
    return { x: cx + Math.cos(a) * rx, y: cy + Math.sin(a) * ry };
  });
}

function roundedRect(w: number, h: number, r: number): Pt[] {
  return [
    ...arc(w - r, r, r, r, -0.25, 0, 5),
    ...arc(w - r, h - r, r, r, 0, 0.25, 5),
    ...arc(r, h - r, r, r, 0.25, 0.5, 5),
    ...arc(r, r, r, r, 0.5, 0.75, 5),
  ];
}

/** Five points, stretched so that the star touches all four sides of its box. */
function star(w: number, h: number): Pt[] {
  const raw = Array.from({ length: 10 }, (_, i) => {
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const r = i % 2 ? 0.45 : 1;
    return { x: Math.cos(a) * r, y: Math.sin(a) * r };
  });
  const b = pointsBox(raw);
  return raw.map((p) => ({ x: ((p.x - b.x) / b.w) * w, y: ((p.y - b.y) / b.h) * h }));
}

/** The usual heart curve, starting at the notch. */
function heart(w: number, h: number): Pt[] {
  const raw = Array.from({ length: 48 }, (_, i) => {
    const a = (i / 48) * Math.PI * 2;
    return {
      x: 16 * Math.sin(a) ** 3,
      y: -(13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)),
    };
  });
  const b = pointsBox(raw);
  return raw.map((p) => ({ x: ((p.x - b.x) / b.w) * w, y: ((p.y - b.y) / b.h) * h }));
}

function cloud(w: number, h: number): Pt[] {
  const raw = Array.from({ length: 64 }, (_, i) => {
    const a = (i / 64) * Math.PI * 2;
    const r = 0.88 + 0.12 * Math.abs(Math.sin(a * 4));
    return { x: Math.cos(a) * r, y: Math.sin(a) * r };
  });
  const b = pointsBox(raw);
  return raw.map((p) => ({ x: ((p.x - b.x) / b.w) * w, y: ((p.y - b.y) / b.h) * h }));
}

/** Outline of a shape in a box whose top-left corner is (0, 0). Clockwise. */
export function shapeOutline(kind: ShapeKind, w: number, h: number): Pt[] {
  const at = (...xy: number[]): Pt[] => Array.from({ length: xy.length / 2 }, (_, i) => ({ x: xy[i * 2] * w, y: xy[i * 2 + 1] * h }));
  switch (kind) {
    case 'round':
      return roundedRect(w, h, Math.min(18, w / 4, h / 4));
    case 'ellipse':
      return arc(w / 2, h / 2, w / 2, h / 2, 0, 1, 48).slice(0, -1);
    case 'diamond':
      return at(0.5, 0, 1, 0.5, 0.5, 1, 0, 0.5);
    case 'triangle':
      return at(0.5, 0, 1, 1, 0, 1);
    case 'parallelogram':
      return at(0.2, 0, 1, 0, 0.8, 1, 0, 1);
    case 'hexagon':
      return at(0.2, 0, 0.8, 0, 1, 0.5, 0.8, 1, 0.2, 1, 0, 0.5);
    case 'cylinder': {
      const ry = Math.min(h * 0.15, w * 0.2);
      return [...arc(w / 2, ry, w / 2, ry, 0.5, 1, 12), ...arc(w / 2, h - ry, w / 2, ry, 0, 0.5, 12)];
    }
    case 'document': {
      const wave = Array.from({ length: 13 }, (_, i) => {
        const x = 1 - i / 12;
        return { x: x * w, y: h * (0.9 + 0.1 * Math.sin(x * Math.PI * 2)) };
      });
      return [...at(0, 0, 1, 0), ...wave];
    }
    case 'cloud':
      return cloud(w, h);
    case 'star':
      return star(w, h);
    case 'heart':
      return heart(w, h);
    case 'speech':
      return at(0, 0, 1, 0, 1, 0.8, 0.42, 0.8, 0.22, 1, 0.24, 0.8, 0, 0.8);
    case 'rect':
      return at(0, 0, 1, 0, 1, 1, 0, 1);
  }
}

/** The element's outline before rotation, in world units. */
function flatOutline(el: El): Pt[] {
  const pts = shapeOutline(el.type === 'shape' ? el.kind : 'rect', el.w, el.h);
  return pts.map((p) => ({ x: p.x + el.x, y: p.y + el.y }));
}

/** Closed outline that follows the real shape and its rotation. Strokes and lines give their box. */
export function outline(el: El): Pt[] {
  if (el.type === 'line') {
    const b = elBox(el);
    return shapeOutline('rect', b.w, b.h).map((p) => ({ x: p.x + b.x, y: p.y + b.y }));
  }
  const c = center(el);
  return flatOutline(el).map((p) => rotate(p, c, el.angle));
}

/* ------------------------------------------------------------------ bounds */

const unbound: Resolve = () => undefined;

/** Average glyph width in ems: generous for Arabic, about right for Latin. */
const GLYPH = 0.52;

/** Rough size of wrapped text. Exact sizes need fonts, which hit tests must not wait for. */
function textSize(s: string, size: number, maxW: number): { w: number; h: number } {
  let w = 0;
  let lines = 0;
  for (const line of s.split('\n')) {
    const lw = line.length * size * GLYPH;
    w = Math.max(w, Math.min(maxW, lw));
    lines += Math.max(1, Math.ceil(lw / maxW));
  }
  return { w, h: s ? lines * size * 1.35 : 0 };
}

const longer = (b: { ar: string; en: string }) => (b.ar.length > b.en.length ? b.ar : b.en);

/** Longest label line before it wraps, as in the original map. */
const LABEL_WIDTH = 250;

/** Room taken by the label of a line, or null without one. */
function labelBox(line: LineEl, g: LineGeom): Box | null {
  const s = longer(line.label);
  if (!s) return null;
  const t = textSize(s, line.fontSize, LABEL_WIDTH);
  return { x: g.label.x - t.w / 2 - 8, y: g.label.y - t.h / 2 - 4, w: t.w + 16, h: t.h + 8 };
}

/** Upright bounds of what is drawn: rotation, bent lines, arrowheads and labels included. */
export function elBox(el: El, resolve: Resolve = unbound): Box {
  if (el.type === 'line') {
    const g = resolveLine(el, resolve);
    // Half the width of an arrowhead, which grows with the stroke.
    const head = el.startHead !== 'none' || el.endHead !== 'none' ? 5 + el.strokeWidth * 1.2 : 0;
    const box = growBox(pointsBox(g.points), head + el.strokeWidth / 2);
    const label = labelBox(el, g);
    return label ? unionBox(box, label) : box;
  }
  if (!el.angle) return { x: el.x, y: el.y, w: el.w, h: el.h };
  const cos = Math.abs(Math.cos(el.angle));
  const sin = Math.abs(Math.sin(el.angle));
  const w = el.w * cos + el.h * sin;
  const h = el.w * sin + el.h * cos;
  return { x: el.x + (el.w - w) / 2, y: el.y + (el.h - h) / 2, w, h };
}

/** Bounds of several elements, or null when there are none. */
export function boundsOf(els: El[], resolve?: Resolve): Box | null {
  if (!els.length) return null;
  const [first, ...rest] = els.map((e) => elBox(e, resolve));
  return unionBox(first, ...rest);
}

/* --------------------------------------------------------------- hit tests */

/** Does a pen stroke pass within `tol` of the point? Both relative to the element. */
function nearStroke(pts: number[], x: number, y: number, tol: number): boolean {
  if (pts.length < 6) return pts.length >= 2 && Math.hypot(x - pts[0], y - pts[1]) <= tol;
  for (let i = 0; i + 4 < pts.length; i += 3) {
    if (segmentDistance(x, y, pts[i], pts[i + 1], pts[i + 3], pts[i + 4]) <= tol) return true;
  }
  return false;
}

/** The text of an unfilled shape can be grabbed; the empty paper around it cannot. */
function shapeTextHit(el: ShapeEl, p: Pt): boolean {
  const inner = Math.max(el.w * 0.8, 1);
  const title = textSize(longer(el.title), el.fontSize, inner);
  const body = textSize(longer(el.body), el.fontSize * 0.75, inner);
  const w = Math.max(title.w, body.w);
  const h = title.h + body.h;
  if (!h) return false;
  const c = center(el);
  return Math.abs(p.x - c.x) <= w / 2 && Math.abs(p.y - c.y) <= h / 2;
}

/**
 * The frame title sits at its start side, which depends on the reading
 * direction of the viewer; geometry does not know it, so both ends count.
 */
function frameLabelHit(el: FrameEl, p: Pt): boolean {
  const t = textSize(longer(el.title), 25, el.w);
  if (!t.h) return false;
  const y = p.y - el.y;
  const x = Math.min(p.x - el.x, el.x + el.w - p.x);
  return y >= 0 && y <= 42 && x >= 0 && x <= t.w + 20;
}

/** Half the width of the ink. Highlighter and reed pen are drawn wider than their nominal width. */
const inkRadius = (el: El) => el.strokeWidth * (el.type !== 'pen' ? 0.5 : el.mode === 'marker' ? 2.5 : el.mode === 'reed' ? 1.5 : 0.6);

/** A status paints the shape by itself, except the plain one, which leaves it empty. */
const isFilled = (el: ShapeEl) => (el.status ? el.status !== 'plain' : el.fillStyle !== 'none');

/** Does the point touch the element? `tol` is in world units. */
export function hitEl(el: El, pt: Pt, tol: number, resolve: Resolve = unbound): boolean {
  const reach = tol + inkRadius(el);
  if (!boxHit(growBox(elBox(el, resolve), reach), pt)) return false;
  if (el.type === 'line') {
    const g = resolveLine(el, resolve);
    const label = labelBox(el, g);
    return distanceTo(pt, g.points, false) <= reach || (!!label && boxHit(label, pt));
  }
  const p = rotate(pt, center(el), -el.angle);
  if (el.type === 'pen') return nearStroke(el.pts, p.x - el.x, p.y - el.y, reach);
  if (el.type !== 'frame' && el.type !== 'shape') return boxHit(growBox(el, reach), p);
  const edge = flatOutline(el);
  if (distanceTo(p, edge, true) <= reach) return true;
  if (el.type === 'frame') return frameLabelHit(el, p);
  return inPolygon(p, edge) && (isFilled(el) || shapeTextHit(el, p));
}

/** What is actually drawn, as a polyline in world units. */
function trace(el: El, resolve: Resolve): { pts: Pt[]; closed: boolean } {
  if (el.type === 'line') return { pts: resolveLine(el, resolve).points, closed: false };
  if (el.type !== 'pen') return { pts: outline(el), closed: true };
  const c = center(el);
  const at = (i: number) => rotate({ x: el.x + el.pts[i * 3], y: el.y + el.pts[i * 3 + 1] }, c, el.angle);
  return { pts: Array.from({ length: Math.floor(el.pts.length / 3) }, (_, i) => at(i)), closed: false };
}

/** Evenly spaced points along a path. */
export function resample(pts: Pt[], count: number, closed = false): Pt[] {
  const path = closed ? [...pts, pts[0]] : pts;
  const at = [0];
  for (let i = 1; i < path.length; i++) at.push(at[i - 1] + Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y));
  const total = at[at.length - 1];
  const step = total / (closed ? count : Math.max(1, count - 1));
  let i = 1;
  return Array.from({ length: count }, (_, k) => {
    const s = Math.min(total, k * step);
    while (i < path.length - 1 && at[i] < s) i++;
    if (path.length < 2) return path[0];
    const span = at[i] - at[i - 1];
    const t = span ? (s - at[i - 1]) / span : 0;
    return { x: path[i - 1].x + (path[i].x - path[i - 1].x) * t, y: path[i - 1].y + (path[i].y - path[i - 1].y) * t };
  });
}

/**
 * Lasso selection. A quick loop drawn by hand often cuts a corner, so an
 * element counts as inside when at least four fifths of its outline is.
 */
export function lassoContains(polygon: Pt[], el: El, resolve: Resolve = unbound): boolean {
  if (polygon.length < 3) return false;
  if (!boxHit(pointsBox(polygon), elBox(el, resolve))) return false;
  const { pts, closed } = trace(el, resolve);
  if (!pts.length) return false;
  const probes = resample(pts, 40, closed);
  return probes.filter((p) => inPolygon(p, polygon)).length >= probes.length * 0.8;
}

/** Does the eraser, moving from a to b, touch the element? */
export function segmentHitsEl(a: Pt, b: Pt, el: El, tol: number, resolve: Resolve = unbound): boolean {
  const reach = tol + inkRadius(el);
  if (!boxHit(growBox(elBox(el, resolve), reach), pointsBox([a, b]))) return false;
  // Inside a filled shape, on a label or on text there is no outline to cross.
  if (hitEl(el, a, tol, resolve) || hitEl(el, b, tol, resolve)) return true;
  const { pts, closed } = trace(el, resolve);
  return pts.length > 0 && segmentNearPath(a, b, pts, closed, reach);
}
