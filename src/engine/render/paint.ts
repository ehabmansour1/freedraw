import { pointsBox } from '../geometry';
import { crossHatch, curve, dots, hachure, plain, polygon, segment, smooth, type Rng } from '../sketch';
import { isolate } from '../text';
import { paperColor, themed } from '../theme';
import type { FillStyle, Lang, Op, Pt, StrokeStyle, Style, Theme } from '../types';
import type { TextBlock, TextTarget } from './blocks';

/** What drawing one element needs to know, and the brushes every element shares. */
export interface Painter {
  r: Rng;
  lang: Lang;
  theme: Theme;
  /** Roughness of the element: 0, 1 or 2. */
  rough: number;
  /** Field that is being typed into, drawn by the text editor instead. */
  hide: TextTarget | null;
}

const HACHURE_WIDTH = 2.2;
const CHALK = 0.42;
const HALO_WIDTH = 5;

/** Outline in paper colour around text, in units of its size: 5 at the usual sizes. */
export const haloWidth = (size: number) => Math.max(HALO_WIDTH, size * 0.2);

export function dashOf(style: StrokeStyle, sw: number): number[] | undefined {
  if (style === 'dashed') return [sw * 4 + 2, sw * 3.4 + 2];
  // A round cap turns a tiny dash into a dot.
  if (style === 'dotted') return [0.1, sw * 2 + 2.5];
  return undefined;
}

/** Dashes only read as dashes when the pen passes once. */
const passesOf = (style: StrokeStyle) => (style === 'solid' ? 2 : 1);

export const strokeOp = (d: string, stroke: string, sw: number, dash?: number[]): Op => ({ t: 'path', d, stroke, sw, dash, cap: 'round' });

/** Fills an outline with one of the pencil patterns or flat paint. */
export function fillOps(p: Painter, pts: Pt[], color: string, style: FillStyle, alpha?: number): Op[] {
  if (style === 'none') return [];
  const shape = plain(pts);
  if (style === 'solid') return [{ t: 'path', d: shape, fill: themed(color, p.theme, 'fill'), alpha }];
  // Thin lines in the deep tint of a dark theme would vanish, so they are drawn like coloured chalk.
  const light = p.theme === 'light';
  const paint = themed(color, p.theme, light ? 'fill' : 'ink');
  if (!light) alpha = (alpha ?? 1) * CHALK;
  const box = pointsBox(pts);
  const amp = p.rough;
  if (style === 'dots') {
    return [{ t: 'path', d: dots(p.r, box, { amp }), stroke: paint, sw: 4, cap: 'round', clip: shape, alpha }];
  }
  // The board leans the other way when it is mirrored, and so do its pencil lines.
  const flip = p.lang === 'ar';
  const d = style === 'cross' ? crossHatch(p.r, box, { amp }) : hachure(p.r, box, { amp, flip });
  return [{ t: 'path', d, stroke: paint, sw: HACHURE_WIDTH, cap: 'round', clip: shape, alpha }];
}

/** Adds points on long straight stretches, so a long line can waver. */
export function densify(pts: Pt[], step = 24): Pt[] {
  return pts.flatMap((p, i) => {
    const q = pts[i + 1];
    if (!q) return [p];
    const n = Math.max(1, Math.ceil(Math.hypot(q.x - p.x, q.y - p.y) / step));
    return Array.from({ length: n }, (_, k) => ({ x: p.x + ((q.x - p.x) * k) / n, y: p.y + ((q.y - p.y) * k) / n }));
  });
}

const SHARP = Math.cos((34 * Math.PI) / 180);

/** Splits a closed outline at its corners: straight sides and curves become separate strokes. */
function strokesOf(pts: Pt[]): Pt[][] {
  const n = pts.length;
  const at = (i: number) => pts[(i + n) % n];
  const corner = pts.flatMap((p, i) => {
    const a = at(i - 1);
    const b = at(i + 1);
    const ux = p.x - a.x, uy = p.y - a.y, vx = b.x - p.x, vy = b.y - p.y;
    const len = Math.hypot(ux, uy) * Math.hypot(vx, vy) || 1;
    return (ux * vx + uy * vy) / len < SHARP ? [i] : [];
  });
  if (!corner.length) return [];
  return corner.map((from, k) => {
    const to = k + 1 < corner.length ? corner[k + 1] : corner[0] + n;
    return Array.from({ length: to - from + 1 }, (_, i) => at(from + i));
  });
}

/** Draws a closed outline by hand. */
function outlinePath(p: Painter, pts: Pt[], style: StrokeStyle, steady = 1): string {
  const amp = p.rough * steady;
  if (!amp) return plain(pts);
  const passes = passesOf(style);
  const strokes = strokesOf(pts);
  if (!strokes.length) return curve(p.r, densify([...pts, pts[0]]).slice(0, -1), { amp, passes, closed: true });
  if (strokes.every((s) => s.length === 2)) return polygon(p.r, pts, { amp, passes });
  return Array.from({ length: passes }, () => strokes.map((s) => strokePath(p, s, amp)).join(' ')).join(' ');
}

const strokePath = (p: Painter, pts: Pt[], amp: number) =>
  pts.length === 2 ? segment(p.r, pts[0], pts[1], amp) : curve(p.r, densify(pts), { amp, passes: 1 });

export const outlineOp = (p: Painter, pts: Pt[], s: Pick<Style, 'strokeWidth' | 'strokeStyle'>, color: string, steady = 1): Op =>
  strokeOp(outlinePath(p, pts, s.strokeStyle, steady), themed(color, p.theme), s.strokeWidth, dashOf(s.strokeStyle, s.strokeWidth));

/** An open curve through points, both ends free. */
export function openPath(p: Painter, pts: Pt[], passes = 1): string {
  return p.rough ? curve(p.r, densify(pts), { amp: p.rough, passes }) : smooth(pts);
}

/** Text of a block, one op per line. `color` overrides the block's own colour and is already themed. */
export function textOps(p: Painter, b: TextBlock, o: { halo?: boolean; color?: string } = {}): Op[] {
  if (p.hide && p.hide.field === b.field && (p.hide.item ?? '') === (b.item ?? '')) return [];
  const { box, layout, anchor } = b;
  const x = anchor === 'left' ? box.x : anchor === 'right' ? box.x + box.w : box.x + box.w / 2;
  const fill = o.color ?? themed(b.color, p.theme);
  const halo = o.halo ? paperColor(p.theme) : undefined;
  return layout.lines.flatMap(({ s }, i): Op[] =>
    s
      ? [{
          t: 'text', x, y: box.y + layout.lineH * i + layout.ascent, s: isolate(s, layout.dir), size: b.size, font: b.font,
          weight: b.weight === 400 ? undefined : b.weight, fill, halo, anchor, dir: layout.dir,
        }]
      : []);
}
