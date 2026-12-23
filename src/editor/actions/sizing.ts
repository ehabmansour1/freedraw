import { center, rotate } from '@/engine/geometry';
import { drawAngle, measureEl, rowHeights, type RenderCtx } from '@/engine/render';
import type { Box, El, Lang, TextEl } from '@/engine/types';

/** Sizes that follow the text, and resizing that keeps one point of an element where it is. */

/**
 * Gives a box a new size while the point at (fx, fy), as fractions of the box,
 * stays at the same place on the board, also when the element is turned.
 */
export function resizeAbout(box: Box, w: number, h: number, fx: number, fy: number, angle = 0): Box {
  const fixed = rotate({ x: box.x + box.w * fx, y: box.y + box.h * fy }, center(box), angle);
  const off = rotate({ x: (fx - 0.5) * w, y: (fy - 0.5) * h }, { x: 0, y: 0 }, angle);
  return { x: fixed.x - off.x - w / 2, y: fixed.y - off.y - h / 2, w, h };
}

const LANGS: Lang[] = ['ar', 'en'];

/** One size serves both languages, so the larger text counts. */
function needs(el: El, ctx?: RenderCtx) {
  const sizes = LANGS.map((lang) => measureEl(el, lang, ctx));
  return { w: Math.max(...sizes.map((s) => s.w)), h: Math.max(...sizes.map((s) => s.h)) };
}

/** Side of a text that stays put while it grows, as a fraction of its width: the right one for Arabic. */
export const heldSide = (el: Pick<TextEl, 'align'>, lang: Lang) => (el.align === 'center' ? 0.5 : (el.align === 'start') === (lang === 'ar') ? 1 : 0);

/**
 * The element with the size its text needs. Boxes grow downwards and never get
 * smaller than `least`; free text hugs its words.
 */
export function fitted<T extends El>(el: T, lang: Lang, ctx?: RenderCtx, least = el.h): T {
  switch (el.type) {
    case 'text': {
      const need = needs(el);
      return { ...el, ...resizeAbout(el, el.autoWidth ? need.w : el.w, need.h, heldSide(el, lang), 0, el.angle) };
    }
    case 'table': {
      const [ar, en] = LANGS.map((l) => rowHeights(el, l));
      const rows = ar.map((h, i) => Math.max(h, en[i]));
      return rows.every((h, i) => h === el.rows[i]) ? el : { ...el, rows, h: rows.reduce((a, b) => a + b, 0) };
    }
    case 'legend':
      return ctx ? { ...el, h: needs(el, ctx).h } : el;
    case 'shape':
    case 'note':
    case 'timeline': {
      const h = Math.max(least, needs(el).h);
      return h === el.h ? el : { ...el, ...resizeAbout(el, el.w, h, 0.5, 0, drawAngle(el, lang)) };
    }
    default:
      return el;
  }
}

/** The renderer writes text down to this share of its size before it lets it run over the edge. */
const SHRINK = 0.62;

/** Smallest box an element may be given by hand: small, but its text still fits when it shrinks. */
export function smallest(el: El, w: number): { w: number; h: number } {
  if (el.type === 'shape' || el.type === 'note') {
    const need = needs({ ...el, w, fontSize: el.fontSize * SHRINK });
    return { w: Math.max(24, need.w), h: Math.max(24, need.h) };
  }
  if (el.type === 'timeline') return needs({ ...el, w, h: 0 });
  if (el.type === 'table') return { w: el.cols.length * 32, h: 0 };
  if (el.type === 'legend') return { w: 160, h: 40 };
  return { w: 8, h: 8 };
}
