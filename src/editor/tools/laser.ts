import { opsFor } from '@/engine/render';
import type { Op, PenEl, Pt } from '@/engine/types';
import { makeEl } from '../actions/make';
import type { Surface } from '../pointer/surface';
import type { ToolEvent, ToolHandler } from './types';

const LIFE = 1100;
const WIDTH = 7;
const RED = '#e03131';

interface Spot extends Pt {
  born: number;
}

/** A glowing trail for pointing at things while talking. It fades by itself and is never stored. */
export function laserTool(surface: Surface): ToolHandler {
  const { editor } = surface;
  let strokes: Spot[][] = [];
  let down = false;

  const add = (e: ToolEvent) => strokes[strokes.length - 1].push(...e.trail.map((p) => ({ x: p.x, y: p.y, born: performance.now() })));

  const fade = (now: number) => {
    strokes = strokes.map((s) => s.filter((p) => now - p.born < LIFE)).filter((s) => s.length);
    // While the button is held the stroke may be empty and still go on.
    if (down && !strokes.length) strokes = [[]];
    return down || strokes.length > 0;
  };

  return {
    id: 'laser',
    cursor: () => {
      const dot = `<svg xmlns='http://www.w3.org/2000/svg' width='20' height='20'><circle cx='10' cy='10' r='5' fill='${RED}' stroke='white' stroke-width='1.5'/></svg>`;
      return `url("data:image/svg+xml,${encodeURIComponent(dot)}") 10 10, crosshair`;
    },
    down(e) {
      down = true;
      strokes.push([]);
      add(e);
      surface.animate(fade);
    },
    move(e) {
      if (down) add(e);
    },
    up() {
      down = false;
    },
    cancel() {
      down = false;
    },
    leave() {
      down = false;
      strokes = [];
    },
    overlay() {
      if (!strokes.some((s) => s.length)) return null;
      const now = performance.now();
      const width = surface.px(WIDTH);
      const base = makeEl(editor, 'pen', { x: 0, y: 0, w: 0, h: 0 }, { mode: 'pen', opacity: 100 });
      const ink = (spots: Spot[], stroke: string, strokeWidth: number): Op[] => {
        // Pressure stands for age, so the tail gets thin before it disappears.
        const pts = spots.flatMap((p) => [p.x, p.y, Math.max(0.02, 1 - (now - p.born) / LIFE)]);
        const el: PenEl = { ...base, stroke, strokeWidth, pts };
        return opsFor(el, surface.view());
      };
      return {
        ops: strokes.filter((s) => s.length).flatMap((s) => [...ink(s, RED, width).map((op): Op => (op.t === 'path' ? { ...op, alpha: 0.85 } : op)), ...ink(s, '#ffc9c9', width * 0.35)]),
      };
    },
  };
}
