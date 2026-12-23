import { boxContains, boxHit, growBox } from '@/engine/geometry';
import type { Box, Lang, Pt } from '@/engine/types';

/** Finds room on the board for things that come without a place of their own. */

interface Extent {
  w: number;
  h: number;
}

/** Something on the board that needs its room; a frame also takes things in. */
export interface Taken {
  box: Box;
  frame: boolean;
}

/** Free paper around a new drawing, and between it and the present one. */
const MARGIN = 24;
const GAP = 160;
/** Places tried in each direction from the middle of the screen. */
const STEPS = 6;

/** Middle of a new drawing beside the present one, on the side where reading goes on, tops in line. */
export function beside(content: Box, size: Extent, lang: Lang): Pt {
  const x = lang === 'ar' ? content.x - GAP - size.w / 2 : content.x + content.w + GAP + size.w / 2;
  return { x, y: content.y + size.h / 2 };
}

/**
 * Middle of the free place on screen that is nearest to the middle of the
 * screen, or null when everything is taken. Inside a frame counts as free,
 * across its border does not.
 */
export function freePlace(taken: Taken[], view: Box, size: Extent): Pt | null {
  const middle = { x: view.x + view.w / 2, y: view.y + view.h / 2 };
  const reach = { x: Math.max(0, view.w / 2 - size.w / 2 - MARGIN), y: Math.max(0, view.h / 2 - size.h / 2 - MARGIN) };
  const near = taken.filter((t) => boxHit(t.box, view));
  const places: Pt[] = [];
  for (let i = -STEPS; i <= STEPS; i++) for (let j = -STEPS; j <= STEPS; j++) places.push({ x: middle.x + (reach.x * i) / STEPS, y: middle.y + (reach.y * j) / STEPS });
  places.sort((a, b) => Math.hypot(a.x - middle.x, a.y - middle.y) - Math.hypot(b.x - middle.x, b.y - middle.y));
  const free = (p: Pt) => {
    const box = growBox({ x: p.x - size.w / 2, y: p.y - size.h / 2, w: size.w, h: size.h }, MARGIN);
    return near.every((t) => !boxHit(t.box, box) || (t.frame && boxContains(t.box, box)));
  };
  return places.find(free) ?? null;
}
