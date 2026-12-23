import { fontStack, layoutText, type Dir, type TextLayout, type TextRole } from '../text';
import { INK } from '../theme';
import type { Align, Box, FontKey, Lang } from '../types';

/**
 * Where every piece of text of an element goes. The renderer draws these
 * blocks, the size checks add them up, and the text editor lays its input over
 * the same block, so all three always agree.
 */

/** The same names the editor uses for the field being edited. */
export interface TextTarget {
  field: string;
  /** Milestone id in a timeline, "row,column" in a table. */
  item?: string;
}

export interface TextBlock extends TextTarget {
  /** The column the lines are aligned in, and the height they take. World units. */
  box: Box;
  text: string;
  layout: TextLayout;
  /** CSS font-family list. */
  font: string;
  size: number;
  weight: number;
  anchor: 'left' | 'center' | 'right';
  /** Light-paper colour. */
  color: string;
}

export const sameTarget = (a: TextTarget, b: TextTarget | null | undefined) =>
  !!b && a.field === b.field && (a.item ?? '') === (b.item ?? '');

/** Logical alignment to a physical side, for a block that reads in `dir`. */
export function anchorOf(align: Align, dir: Dir): TextBlock['anchor'] {
  if (align === 'center') return 'center';
  return (align === 'start') === (dir === 'rtl') ? 'right' : 'left';
}

interface Spec extends TextTarget {
  text: string;
  x: number;
  w: number;
  font: FontKey;
  size: number;
  role: TextRole;
  weight?: number;
  lang: Lang;
  anchor: TextBlock['anchor'];
  color?: string;
  wrap?: boolean;
}

export function makeBlock(s: Spec): TextBlock {
  const weight = s.weight ?? 400;
  const layout = layoutText(s.text, {
    font: s.font, size: s.size, lang: s.lang, role: s.role, weight, maxWidth: s.wrap === false ? undefined : Math.max(s.w, s.size),
  });
  return {
    field: s.field,
    item: s.item,
    text: s.text,
    box: { x: s.x, y: 0, w: s.w, h: layout.h },
    layout,
    font: fontStack(s.font, s.lang, s.role),
    size: s.size,
    weight,
    anchor: s.anchor,
    color: s.color ?? INK,
  };
}

/** Piles blocks up from 0 and returns their height. */
export function stack(blocks: TextBlock[], gap: number): number {
  let y = 0;
  blocks.forEach((b, i) => {
    if (i) y += gap;
    b.box.y = y;
    y += b.box.h;
  });
  return y;
}

/** Half sizes keep the text crisp and measurements reusable. */
export const half = (v: number) => Math.round(v * 2) / 2;

/**
 * A box keeps one size in both languages while its text does not, so the longer
 * language is written a little smaller instead of running over the edge.
 */
const SCALES = [1, 0.93, 0.86, 0.8, 0.74, 0.68, 0.62];

export function fitted<T extends { height: number }>(max: number, build: (k: number) => T): T {
  let out = build(1);
  for (let i = 1; out.height > max + 2 && i < SCALES.length; i++) out = build(SCALES[i]);
  return out;
}
