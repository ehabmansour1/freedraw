import { boxHit, growBox, unionBox } from '@/engine/geometry';
import type { Box, Lang, Pt } from '@/engine/types';

/** Finds places for new items that came without one. */

export interface Size {
  w: number;
  h: number;
}

/** Room for an arrow with a short label between neighbours, and between rows. */
export const GAP = { x: 96, y: 72 };
/** Around what lies in a frame, and at its top, where its name stands. */
export const FRAME = { pad: 32, head: 56 };
/** So wide a row gets before the next one begins. */
const ROW = 1_200;

/** Rows in the direction of reading, from the corner where reading starts. The answer is in the order of `sizes`. */
export function inRows(sizes: Size[], corner: Pt, lang: Lang, width = ROW): Box[] {
  const out: Box[] = [];
  let [at, y, high] = [0, 0, 0];
  for (const { w, h } of sizes) {
    if (at && at + w > width) {
      y += high + GAP.y;
      [at, high] = [0, 0];
    }
    out.push({ x: lang === 'ar' ? corner.x - at - w : corner.x + at, y: corner.y + y, w, h });
    at += w + GAP.x;
    high = Math.max(high, h);
  }
  return out;
}

export type Side = 'next' | 'before' | 'above' | 'below';

/** Directly beside something, middles in line; further on when that place is taken. */
export function besideItem(from: Box, { w, h }: Size, side: Side, gap: number | undefined, lang: Lang, taken: Box[]): Pt {
  const across = side === 'above' || side === 'below';
  const left = side === (lang === 'ar' ? 'next' : 'before');
  const space = gap ?? (across ? GAP.y : GAP.x);
  const at: Pt = across
    ? { x: from.x + from.w / 2 - w / 2, y: side === 'above' ? from.y - space - h : from.y + from.h + space }
    : { x: left ? from.x - space - w : from.x + from.w + space, y: from.y + from.h / 2 - h / 2 };
  // Somebody who says how far wants exactly that.
  if (gap !== undefined) return at;
  const free = (p: Pt) => !taken.some((b) => boxHit(growBox(b, 8), { ...p, w, h }));
  const step = across ? w + 48 : h + 36;
  for (let i = 0; i < 9; i++) {
    const off = Math.ceil(i / 2) * (i % 2 ? 1 : -1) * step;
    const p = across ? { x: at.x + off, y: at.y } : { x: at.x, y: at.y + off };
    if (free(p)) return p;
  }
  return at;
}

/** Where a new drawing starts: beside the present one where reading goes on, or in the middle of an empty board. */
export function cornerFor(present: Box | null, lang: Lang): Pt {
  if (!present) return { x: 0, y: 0 };
  return { x: lang === 'ar' ? present.x - GAP.x * 1.5 : present.x + present.w + GAP.x * 1.5, y: present.y };
}

export const around = (boxes: Box[]): Box | null => (boxes.length ? unionBox(boxes[0], ...boxes.slice(1)) : null);
