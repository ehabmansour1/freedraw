import { unionBox } from '@/engine/geometry';
import type { Box, Pt } from '@/engine/types';
import type { Size } from '../shared/camera';

/** How the board is laid on the small map. */
export interface Placement {
  /** Map pixels per world unit. */
  scale: number;
  /** Map position of the world's origin. */
  x: number;
  y: number;
}

const MARGIN = 8;

/** The map shows the drawing and also the view, so nobody gets lost beside the drawing. */
export function placeMap(content: Box, view: Box, size: Size): Placement {
  const all = unionBox(content, view);
  const scale = Math.min((size.w - MARGIN * 2) / Math.max(1, all.w), (size.h - MARGIN * 2) / Math.max(1, all.h));
  return { scale, x: size.w / 2 - (all.x + all.w / 2) * scale, y: size.h / 2 - (all.y + all.h / 2) * scale };
}

export const toMap = (p: Placement, b: Box): Box => ({ x: b.x * p.scale + p.x, y: b.y * p.scale + p.y, w: b.w * p.scale, h: b.h * p.scale });
export const toWorld = (p: Placement, at: Pt): Pt => ({ x: (at.x - p.x) / p.scale, y: (at.y - p.y) / p.scale });
