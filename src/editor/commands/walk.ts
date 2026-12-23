import { center, elBox } from '@/engine/geometry';
import type { El, LineEl, Pt } from '@/engine/types';
import { els, getEl, selected, type EditorState } from '../store';

export type Heading = 'left' | 'right' | 'up' | 'down';

const WAY: Record<Heading, Pt> = {
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
};

/** Anything more than about 60 degrees off is not "that way" any more. */
const CONE = 0.5;

/**
 * The element an Alt+Arrow press goes to: first along the arrows that are
 * attached to the current one, otherwise the nearest element that way. So the
 * whole board can be walked without a mouse, and a flowchart in its own order.
 */
export function neighbour(s: EditorState, heading: Heading): El | null {
  const resolve = (id: string) => getEl(s, id);
  const middle = (el: El) => center(elBox(el, resolve));
  const all = els(s).filter((el) => el.type !== 'line' && el.type !== 'pen' && el.type !== 'frame');
  const from = selected(s)[0];

  if (!from) {
    const { camera: c, viewport: v } = s;
    return nearest(all, middle, { x: c.x + v.w / 2 / c.z, y: c.y + v.h / 2 / c.z }, null);
  }
  const at = middle(from);
  const linked = new Set(els(s).filter((el): el is LineEl => el.type === 'line').flatMap((line) => otherEnd(line, from.id)));
  const others = all.filter((el) => el.id !== from.id);
  const way = WAY[heading];
  return nearest(others.filter((el) => linked.has(el.id)), middle, at, way) ?? nearest(others, middle, at, way);
}

const otherEnd = (line: LineEl, id: string): string[] => {
  if (line.start?.id === id) return line.end ? [line.end.id] : [];
  return line.end?.id === id && line.start ? [line.start.id] : [];
};

/** Closest element, where being off the wanted direction counts as extra distance. */
function nearest(list: El[], middle: (el: El) => Pt, at: Pt, way: Pt | null): El | null {
  let best: El | null = null;
  let least = Infinity;
  for (const el of list) {
    const p = middle(el);
    const dx = p.x - at.x;
    const dy = p.y - at.y;
    const d = Math.hypot(dx, dy) || 1;
    const along = way ? (dx * way.x + dy * way.y) / d : 1;
    if (along < CONE) continue;
    const cost = d / along;
    if (cost < least) [best, least] = [el, cost];
  }
  return best;
}
