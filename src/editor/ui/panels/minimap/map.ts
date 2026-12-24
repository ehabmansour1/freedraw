import { unionBox } from '@/engine/geometry';
import type { Box, Camera, Pt } from '@/engine/types';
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

/** Shows all of a drawing, however large. The board itself cannot be seen from so far away, so its cameras stop earlier. */
export function mapCamera(content: Box, size: Size): Camera {
  const z = Math.min(1, size.w / Math.max(1, content.w), size.h / Math.max(1, content.h));
  return { x: content.x + (content.w - size.w / z) / 2, y: content.y + (content.h - size.h / z) / 2, z };
}

/** The map shows the drawing and also the view, so nobody gets lost beside the drawing. */
export function placeMap(content: Box, view: Box, size: Size): Placement {
  const all = unionBox(content, view);
  const scale = Math.min((size.w - MARGIN * 2) / Math.max(1, all.w), (size.h - MARGIN * 2) / Math.max(1, all.h));
  return { scale, x: size.w / 2 - (all.x + all.w / 2) * scale, y: size.h / 2 - (all.y + all.h / 2) * scale };
}

export const toMap = (p: Placement, b: Box): Box => ({ x: b.x * p.scale + p.x, y: b.y * p.scale + p.y, w: b.w * p.scale, h: b.h * p.scale });
export const toWorld = (p: Placement, at: Pt): Pt => ({ x: (at.x - p.x) / p.scale, y: (at.y - p.y) / p.scale });
