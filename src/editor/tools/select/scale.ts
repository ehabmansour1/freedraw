import { center, rotate } from '@/engine/geometry';
import type { RenderCtx } from '@/engine/render';
import type { Box, El, Pt } from '@/engine/types';
import { fitted, resizeAbout } from '../../actions/sizing';

/** Changing the size and rotation of elements. Pure: elements in, elements out. */

const FONT = { least: 6, most: 600 };
const fontOf = (size: number, k: number) => Math.min(FONT.most, Math.max(FONT.least, Math.round(size * k * 10) / 10));

const scaled = (v: number[], k: number) => v.map((n) => n * k);

const flat = (pts: number[], step: 2 | 3, kx: number, ky: number) => pts.map((v, i) => (i % step === 0 ? v * kx : i % step === 1 ? v * ky : v));

export interface Scale {
  kx: number;
  ky: number;
  /** Both directions alike: then the letters grow too. */
  even: boolean;
}

/**
 * One element with a new box. (fx, fy) is the point of the box that stays put,
 * for elements whose text decides a part of their size.
 */
export function resized(el: El, box: Box, { kx, ky, even }: Scale, fx: number, fy: number, angle: number, ctx: RenderCtx): El {
  const lang = ctx.lang;
  const keep = <T extends El>(next: T): T => ({ ...next, ...resizeAbout(el, next.w, next.h, fx, fy, angle) });
  switch (el.type) {
    case 'text': {
      if (even) return keep(fitted({ ...el, w: el.w * kx, fontSize: fontOf(el.fontSize, kx) }, lang));
      return keep(fitted({ ...el, autoWidth: false, w: Math.max(box.w, el.fontSize) }, lang));
    }
    case 'pen':
      return { ...el, ...box, pts: flat(el.pts, 3, kx, ky) };
    case 'line':
      return { ...el, ...box, pts: flat(el.pts, 2, kx, ky), bend: el.bend * (even ? kx : (kx + ky) / 2) };
    case 'table':
      return keep(fitted({ ...el, w: box.w, h: box.h, cols: scaled(el.cols, kx), rows: scaled(el.rows, ky) }, lang));
    case 'legend':
      return keep(fitted({ ...el, w: box.w }, lang, ctx));
    default:
      return { ...el, ...box };
  }
}

/** Several elements around a fixed point. Texts grow only when both directions grow alike. */
export function scaleAll(list: El[], about: Pt, scale: Scale, ctx: RenderCtx): El[] {
  const { kx, ky, even } = scale;
  return list.map((el) => {
    const at = { x: about.x + (el.x - about.x) * kx, y: about.y + (el.y - about.y) * ky };
    if (el.type === 'line') return resized(el, { ...at, w: el.w * kx, h: el.h * ky }, scale, 0, 0, 0, ctx);
    const c = center(el);
    const to = { x: about.x + (c.x - about.x) * kx, y: about.y + (c.y - about.y) * ky };
    // Free text cannot be stretched, only moved along.
    if (el.type === 'text' && !even) return { ...el, x: to.x - el.w / 2, y: to.y - el.h / 2 };
    const box = { x: to.x - (el.w * kx) / 2, y: to.y - (el.h * ky) / 2, w: el.w * kx, h: el.h * ky };
    const letters = even && 'fontSize' in el ? { fontSize: fontOf(el.fontSize, kx) } : null;
    if (el.type === 'shape' || el.type === 'note') return { ...el, ...box, ...letters };
    if (el.type === 'table') return { ...el, ...box, ...letters, cols: scaled(el.cols, kx), rows: scaled(el.rows, ky) };
    const next = resized(el, box, scale, 0.5, 0.5, el.angle, ctx);
    return { ...next, x: to.x - next.w / 2, y: to.y - next.h / 2 } as El;
  });
}

const normal = (a: number) => {
  const r = a % (Math.PI * 2);
  return Math.abs(r) < 1e-4 ? 0 : r > Math.PI ? r - Math.PI * 2 : r < -Math.PI ? r + Math.PI * 2 : r;
};

/** Turns elements together around a point. Lines keep angle 0 and turn their points. */
export function turnAll(list: El[], about: Pt, by: number): El[] {
  return list.map((el) => {
    if (el.type === 'line') {
      const o = rotate(el, about, by);
      const pts = el.pts.flatMap((_, i) => {
        if (i % 2) return [];
        const p = rotate({ x: el.pts[i], y: el.pts[i + 1] }, { x: 0, y: 0 }, by);
        return [p.x, p.y];
      });
      return { ...el, x: o.x, y: o.y, pts };
    }
    const c = rotate(center(el), about, by);
    return { ...el, x: c.x - el.w / 2, y: c.y - el.h / 2, angle: normal(el.angle + by) };
  });
}
