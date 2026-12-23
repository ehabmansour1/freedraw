import { resolveLine, type LineGeom } from '../connect';
import { arrowHead, ellipse, headPoints, plain, smooth } from '../sketch';
import { INK, LINE_KIND, paperColor, pick, themed } from '../theme';
import type { El, Head, LineEl, Op, Pt } from '../types';
import type { TextBlock } from './blocks';
import { labelBlock } from './layout';
import { dashOf, densify, strokeOp, textOps, type Painter } from './paint';

/** Arrows and lines. */

type Resolve = (id: string) => El | undefined;

/** A line keeps the colours of its kind until somebody picks another one. */
const colorsOf = (el: LineEl) => {
  const kind = LINE_KIND[el.kind];
  return el.stroke === INK ? { stroke: kind.stroke, label: kind.label } : { stroke: el.stroke, label: el.stroke };
};

export function lineLabel(el: LineEl, geom: LineGeom, lang: Painter['lang']): TextBlock {
  return labelBlock(pick(el.label, lang), geom.label, el.fontSize, lang, colorsOf(el).label);
}

export function drawLine(p: Painter, el: LineEl, resolve: Resolve): { ops: Op[]; geom: LineGeom } {
  const geom = resolveLine(el, resolve);
  const { stroke } = colorsOf(el);
  const color = themed(stroke, p.theme);
  const kind = LINE_KIND[el.kind];
  const dash = dashOf(el.strokeStyle, el.strokeWidth) ?? kind.dash ?? undefined;
  const ops: Op[] = [strokeOp(shaft(p, geom, dash ? 1 : 2), color, el.strokeWidth, dash)];
  const reach = Math.hypot(geom.b.x - geom.a.x, geom.b.y - geom.a.y);
  ops.push(...head(p, el.endHead, geom.b, geom.tb, color, el.strokeWidth, reach));
  ops.push(...head(p, el.startHead, geom.a, geom.ta, color, el.strokeWidth, reach));
  const label = lineLabel(el, geom, p.lang);
  if (label.text && p.hide?.field !== 'label') ops.push(labelPaper(p, label), ...textOps(p, label));
  return { ops, geom };
}

/**
 * Both passes meet exactly at the tip and drift apart towards the start, the
 * way a hand aims at its target.
 */
function shaft(p: Painter, { points, d }: LineGeom, passes: number): string {
  if (!p.rough) return d;
  const pts = densify(points, 30);
  let total = 0;
  const at = pts.map((q, i) => (total += i ? Math.hypot(q.x - pts[i - 1].x, q.y - pts[i - 1].y) : 0));
  if (!total) return d;
  // Very short lines must not turn into a scribble.
  const calm = Math.min(1, total / 60) * p.rough;
  return Array.from({ length: passes }, (_, pass) => {
    const j = () => (p.r() * 2 - 1) * (pass ? 2.2 : 0.8) * calm;
    const [sx, sy, cx, cy] = [j(), j(), j() * 2, j() * 2];
    return smooth(pts.map((q, i) => {
      const t = at[i] / total;
      const u = 1 - t;
      return { x: q.x + u * u * sx + 2 * u * t * cx, y: q.y + u * u * sy + 2 * u * t * cy };
    }));
  }).join(' ');
}

function head(p: Painter, kind: Head, tip: Pt, dir: Pt, color: string, sw: number, reach: number): Op[] {
  if (kind === 'none') return [];
  const size = Math.min(10 + sw * 2.7, Math.max(6, reach * 0.45));
  const back = (d: number): Pt => ({ x: tip.x - dir.x * d, y: tip.y - dir.y * d });
  const wobble = (q: Pt): Pt => ({ x: q.x + (p.r() * 2 - 1) * 0.6 * p.rough, y: q.y + (p.r() * 2 - 1) * 0.6 * p.rough });
  if (kind === 'arrow') return [strokeOp(arrowHead(tip, back(1), size), color, sw)];
  const solid = (d: string): Op => ({ t: 'path', d, fill: color, stroke: color, sw: Math.min(sw, 1.6), cap: 'round' });
  if (kind === 'dot') {
    const r = size * 0.32;
    return [solid(ellipse(p.r, back(r * 0.4), r, r, { amp: p.rough * 0.6, passes: 1 }))];
  }
  if (kind === 'triangle') return [solid(plain([tip, ...headPoints(tip, back(1), size, 0.42).map(wobble)]))];
  const [q, s] = headPoints(tip, back(1), size * 0.72, 0.6);
  return [solid(plain([tip, wobble(q), wobble(back(size * 1.2)), wobble(s)]))];
}

/** Rounded paper behind a label, so the line does not run through its words. */
function labelPaper(p: Painter, b: TextBlock): Op {
  const w = b.layout.w + 16;
  const h = b.box.h + 8;
  const x = b.box.x + (b.box.w - w) / 2;
  const y = b.box.y - 4;
  const n = (v: number) => Math.round(v * 10) / 10;
  const c = 6;
  const d = `M${n(x + c)} ${n(y)} h${n(w - 2 * c)} q${c} 0 ${c} ${c} v${n(h - 2 * c)} q0 ${c} ${-c} ${c} h${n(2 * c - w)} q${-c} 0 ${-c} ${-c} v${n(2 * c - h)} q0 ${-c} ${c} ${-c} Z`;
  return { t: 'path', d, fill: paperColor(p.theme), alpha: 0.96 };
}
