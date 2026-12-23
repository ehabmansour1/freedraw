import { getStroke } from 'perfect-freehand';
import { smooth } from '../sketch';
import { themed } from '../theme';
import type { Op, PenEl, Pt } from '../types';
import type { Painter } from './paint';

/** Freehand ink: a pressure pen, a highlighter and the Arabic reed pen. */

/** Strokes are often seen much closer than shapes, so they keep more precision. */
const n2 = (v: number) => Math.round(v * 100) / 100;

const MARKER = 5;
const MARKER_ALPHA = 0.35;
const NIB = 3;
/** The edge of the nib rises to the right, which gives alif its slanted top and ra its thin tail. */
const NIB_ANGLE = (-55 * Math.PI) / 180;

interface Sample extends Pt {
  p: number;
}

function samples(el: PenEl): Sample[] {
  const out: Sample[] = [];
  for (let i = 0; i + 2 < el.pts.length; i += 3) out.push({ x: el.x + el.pts[i], y: el.y + el.pts[i + 1], p: el.pts[i + 2] || 0.5 });
  return out;
}

export function drawPen(p: Painter, el: PenEl): Op[] {
  const pts = samples(el);
  if (!pts.length) return [];
  const color = themed(el.stroke, p.theme);
  if (el.mode === 'marker') {
    // Multiplying with dark paper would swallow the colour.
    const blend = p.theme === 'light' ? 'multiply' : undefined;
    return [{ t: 'path', d: markerPath(pts), stroke: color, sw: el.strokeWidth * MARKER, cap: 'round', alpha: MARKER_ALPHA, blend }];
  }
  return [{ t: 'path', d: el.mode === 'reed' ? reedPath(pts, el.strokeWidth * NIB) : penPath(pts, el.strokeWidth), fill: color }];
}

function penPath(pts: Sample[], width: number): string {
  // A mouse reports the same pressure everywhere; speed then shapes the line instead.
  const simulatePressure = pts.every((q) => q.p === pts[0].p);
  const outline = getStroke(pts.map((q) => [q.x, q.y, q.p]), {
    size: width * 1.25, thinning: 0.55, smoothing: 0.5, streamline: 0.4, simulatePressure, last: true,
  });
  if (!outline.length) return '';
  const ring = outline.map(([x, y]) => ({ x, y }));
  // Closing through the middle of the last side keeps the seam invisible.
  const last = ring[ring.length - 1];
  const seam = { x: (last.x + ring[0].x) / 2, y: (last.y + ring[0].y) / 2 };
  return `${smooth([seam, ...ring, seam], n2)} Z`;
}

function markerPath(pts: Pt[]): string {
  if (pts.length === 1) return `M${n2(pts[0].x)} ${n2(pts[0].y)} h0.1`;
  return smooth(pts, n2);
}

/** Evenly spaced points on a Catmull-Rom curve through softened samples. */
function smoothTrack(pts: Pt[], step: number): Pt[] {
  if (pts.length < 3) return pts;
  const soft = pts.map((q, i) => {
    const a = pts[i - 1];
    const b = pts[i + 1];
    return a && b ? { x: (a.x + 2 * q.x + b.x) / 4, y: (a.y + 2 * q.y + b.y) / 4 } : q;
  });
  const out: Pt[] = [];
  for (let i = 0; i < soft.length - 1; i++) {
    const [a, b, c, d] = [soft[i - 1] ?? soft[i], soft[i], soft[i + 1], soft[i + 2] ?? soft[i + 1]];
    const n = Math.max(1, Math.ceil(Math.hypot(c.x - b.x, c.y - b.y) / step));
    for (let k = 0; k < n; k++) {
      const t = k / n;
      const axis = (m: 'x' | 'y') =>
        b[m] + 0.5 * t * (c[m] - a[m] + t * (2 * a[m] - 5 * b[m] + 4 * c[m] - d[m] + t * (3 * (b[m] - c[m]) + d[m] - a[m])));
      out.push({ x: axis('x'), y: axis('y') });
    }
  }
  out.push(soft[soft.length - 1]);
  return out;
}

/**
 * A flat nib that never turns, dragged along the stroke: strokes along the nib
 * come out thin and strokes across it thick. The area is a strip per stretch in
 * which the nib moves to the same side. All strips run the same way round, so
 * overlaps add up instead of cancelling out.
 */
function reedPath(pts: Pt[], width: number): string {
  const nx = (Math.cos(NIB_ANGLE) * width) / 2;
  const ny = (Math.sin(NIB_ANGLE) * width) / 2;
  const track = smoothTrack(pts, 3);
  if (track.length === 1) {
    // A tap leaves the rhombic dot that Arabic letters are measured in.
    const { x, y } = track[0];
    const q = [[x - nx, y - ny], [x + ny, y - nx], [x + nx, y + ny], [x - ny, y + nx]];
    return `M${q.map(([a, b]) => `${n2(a)} ${n2(b)}`).join(' L')} Z`;
  }
  const side = (a: Pt, b: Pt) => Math.sign((b.x - a.x) * ny - (b.y - a.y) * nx) || 1;
  const strips: string[] = [];
  for (let i = 0; i < track.length - 1; ) {
    const s = side(track[i], track[i + 1]);
    let j = i + 1;
    while (j < track.length - 1 && side(track[j], track[j + 1]) === s) j++;
    const run = track.slice(i, j + 1);
    // Half a unit of thickness, so a stroke exactly along the nib does not vanish.
    const thin = 0.4;
    const edge = (list: Pt[], sign: number) => list.map((q) => `${n2(q.x + sign * nx - (sign * s * thin * ny) / width)} ${n2(q.y + sign * ny + (sign * s * thin * nx) / width)}`);
    strips.push(`M${[...edge(run, s), ...edge([...run].reverse(), -s)].join(' L')} Z`);
    i = j;
  }
  return strips.join(' ');
}
