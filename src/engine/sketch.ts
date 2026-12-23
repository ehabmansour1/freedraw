import type { Box, Pt } from './types';

/**
 * The hand. Every function returns SVG path data, so the same stroke can be
 * drawn on a canvas, written to a file or used in a page. `amp` is how unsteady
 * the hand is: 0 is a ruler, 1 the original process map, 2 a hurried sketch.
 */

export type Rng = () => number;

/** Repeatable random numbers (mulberry32): the same seed always wobbles the same way. */
export function rng(seed: number): Rng {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** FNV-1a, for seeds and ids made from strings. */
export function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export interface Hand {
  amp?: number;
  /** Two passes look like a pen going over the line again. */
  passes?: number;
}

const n1 = (v: number) => Math.round(v * 10) / 10;
const xy = (x: number, y: number) => `${n1(x)} ${n1(y)}`;
/** -1..1 */
const spread = (r: Rng) => r() * 2 - 1;

/** One pen stroke from a to b: slightly bowed, starting early and ending late. */
export function segment(r: Rng, a: Pt, b: Pt, amp = 1): string {
  if (!amp) return `M${xy(a.x, a.y)} L${xy(b.x, b.y)}`;
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const ux = (b.x - a.x) / len;
  const uy = (b.y - a.y) / len;
  const jitter = () => spread(r) * Math.min(1.6, len * 0.012) * amp;
  // Short strokes must not stick out further than they are long.
  const over = r() * Math.min(3.2, len * 0.06) * amp;
  const bow = spread(r) * Math.min(3.2, len * 0.009) * amp;
  const start = xy(a.x - ux * over * 0.5 + jitter(), a.y - uy * over * 0.5 + jitter());
  const end = xy(b.x + ux * over + jitter(), b.y + uy * over + jitter());
  return `M${start} Q${xy((a.x + b.x) / 2 - uy * bow, (a.y + b.y) / 2 + ux * bow)} ${end}`;
}

/** Closed shape with straight sides, each side its own stroke. */
export function polygon(r: Rng, pts: Pt[], { amp = 1, passes = 2 }: Hand = {}): string {
  if (!amp) return plain(pts);
  const out: string[] = [];
  for (let pass = 0; pass < passes; pass++) {
    pts.forEach((p, i) => out.push(segment(r, p, pts[(i + 1) % pts.length], amp)));
  }
  return out.join(' ');
}

/** The exact shape without any wobble, for solid fills and clipping. */
export const plain = (pts: Pt[]) => `M${pts.map((p) => xy(p.x, p.y)).join(' L')} Z`;

export const corners = (b: Box): Pt[] => [
  { x: b.x, y: b.y },
  { x: b.x + b.w, y: b.y },
  { x: b.x + b.w, y: b.y + b.h },
  { x: b.x, y: b.y + b.h },
];

/**
 * Smooth path through the middles of the given points. A point given twice in a
 * row stays a sharp corner.
 */
export function smooth(pts: Pt[], round: (v: number) => number = n1): string {
  if (!pts.length) return '';
  const at = (x: number, y: number) => `${round(x)} ${round(y)}`;
  const last = pts[pts.length - 1];
  const out = [`M${at(pts[0].x, pts[0].y)}`];
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i];
    const q = pts[i + 1];
    out.push(`Q${at(p.x, p.y)} ${at((p.x + q.x) / 2, (p.y + q.y) / 2)}`);
  }
  out.push(`L${at(last.x, last.y)}`);
  return out.join(' ');
}

/** Slow sideways drift of a hand along a stroke of the given length. */
function drift(r: Rng, size: number): (dist: number) => number {
  const long = 150 + r() * 120;
  const short = 55 + r() * 40;
  const p = r() * 6.28;
  const q = r() * 6.28;
  return (d) => size * (0.7 * Math.sin((d / long) * 6.28 + p) + 0.3 * Math.sin((d / short) * 6.28 + q));
}

/**
 * Wobbly stroke through sampled points. Callers sample densely enough for the
 * curve they want (about one point every 10 units).
 */
export function curve(r: Rng, pts: Pt[], { amp = 1, passes = 2, closed = false }: Hand & { closed?: boolean } = {}): string {
  if (pts.length < 2) return '';
  if (!amp) return smooth(pts) + (closed ? ' Z' : '');
  const out: string[] = [];
  for (let pass = 0; pass < passes; pass++) {
    // A closed stroke starts anywhere and runs a little past its own beginning.
    let run = pts;
    if (closed) {
      const from = Math.floor(r() * pts.length);
      run = Array.from({ length: pts.length + 3 }, (_, i) => pts[(from + i) % pts.length]);
    }
    let length = 0;
    const at = run.map((p, i) => (length += i ? Math.hypot(p.x - run[i - 1].x, p.y - run[i - 1].y) : 0));
    const size = Math.min(1.7, length * 0.012) * amp * (pass ? 1.15 : 0.75);
    const dx = drift(r, size);
    const dy = drift(r, size);
    out.push(smooth(run.map((p, i) => ({ x: p.x + dx(at[i]), y: p.y + dy(at[i]) }))));
  }
  return out.join(' ');
}

/** Points along part of an ellipse, angles in radians, clockwise from the end of the x axis. */
export function arcPoints(cx: number, cy: number, rx: number, ry: number, from = 0, to = Math.PI * 2): Pt[] {
  const length = Math.abs(to - from) * Math.max(rx, ry);
  const n = Math.max(6, Math.min(64, Math.ceil(length / 9)));
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = from + ((to - from) * i) / n;
    return { x: cx + Math.cos(a) * rx, y: cy + Math.sin(a) * ry };
  });
}

export function ellipse(r: Rng, c: Pt, rx: number, ry: number, { amp = 1, passes = 2 }: Hand = {}): string {
  if (!amp) {
    return `M${xy(c.x - rx, c.y)} A${xy(rx, ry)} 0 1 1 ${xy(c.x + rx, c.y)} A${xy(rx, ry)} 0 1 1 ${xy(c.x - rx, c.y)} Z`;
  }
  // Without the last sample, which repeats the first.
  const ring = arcPoints(c.x, c.y, rx, ry).slice(0, -1);
  const out: string[] = [];
  for (let pass = 0; pass < passes; pass++) {
    // Each pass is a slightly different oval, as a hand never closes the same circle twice.
    const k = Math.min(0.045, 1.6 / Math.max(rx, ry, 1)) * amp;
    const sx = 1 + spread(r) * k;
    const sy = 1 + spread(r) * k;
    const oval = ring.map((p) => ({ x: c.x + (p.x - c.x) * sx, y: c.y + (p.y - c.y) * sy }));
    out.push(curve(r, oval, { amp, passes: 1, closed: true }));
  }
  return out.join(' ');
}

/** Slanted pencil lines over a box. `flip` slants them the other way, as in a mirrored board. */
export function hachure(r: Rng, b: Box, { amp = 1, gap = 8, flip = false }: { amp?: number; gap?: number; flip?: boolean } = {}): string {
  const slant = b.h * 0.9;
  // Very large boxes get wider gaps instead of thousands of lines.
  const step = Math.max(gap, (b.w + slant) / 900);
  const jitter = () => spread(r) * 0.9 * amp;
  const x = (v: number) => (flip ? 2 * b.x + b.w - v : v);
  const out: string[] = [];
  for (let t = b.x - slant; t < b.x + b.w + step; t += step) {
    out.push(`M${xy(x(t + jitter()), b.y + b.h + 2)} L${xy(x(t + slant + jitter()), b.y - 2)}`);
  }
  return out.join(' ');
}

export function crossHatch(r: Rng, b: Box, o: { amp?: number; gap?: number } = {}): string {
  const gap = (o.gap ?? 8) * 1.25;
  return `${hachure(r, b, { ...o, gap })} ${hachure(r, b, { ...o, gap, flip: true })}`;
}

/** Pencil dots in a loose grid. Each is a very short line, drawn with a round cap. */
export function dots(r: Rng, b: Box, { amp = 1, gap = 9 }: { amp?: number; gap?: number } = {}): string {
  const step = Math.max(gap, Math.sqrt((b.w * b.h) / 6000));
  const out: string[] = [];
  let odd = false;
  for (let y = b.y + step / 2; y < b.y + b.h; y += step * 0.87) {
    for (let x = b.x + (odd ? step : step / 2); x < b.x + b.w; x += step) {
      out.push(`M${xy(x + spread(r) * amp, y + spread(r) * amp)} h0.1`);
    }
    odd = !odd;
  }
  return out.join(' ');
}

/** The two open strokes of an arrow that arrives at `tip` from the direction of `from`. */
export function arrowHead(tip: Pt, from: Pt, size = 15, spreadAngle = 0.46): string {
  const [p, q] = headPoints(tip, from, size, spreadAngle);
  return `M${xy(p.x, p.y)} L${xy(tip.x, tip.y)} L${xy(q.x, q.y)}`;
}

/** The two back corners of an arrow head. */
export function headPoints(tip: Pt, from: Pt, size: number, spreadAngle: number): [Pt, Pt] {
  const len = Math.hypot(tip.x - from.x, tip.y - from.y) || 1;
  const dx = (tip.x - from.x) / len;
  const dy = (tip.y - from.y) / len;
  const at = (a: number): Pt => ({
    x: tip.x - size * (dx * Math.cos(a) - dy * Math.sin(a)),
    y: tip.y - size * (dy * Math.cos(a) + dx * Math.sin(a)),
  });
  return [at(spreadAngle), at(-spreadAngle)];
}
