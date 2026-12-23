import { pointsBox } from '@/engine/geometry';
import { opsFor } from '@/engine/render';
import { recognize, streamline } from '@/engine/simplify';
import type { El, PenEl, Pt } from '@/engine/types';
import { makeEl } from '../actions/make';
import { rehomed } from '../actions/units';
import type { Surface } from '../pointer/surface';
import { place } from './finish';
import { cleanShape, type Clean } from './pen/clean';
import type { ToolEvent, ToolHandler, ToolPoint } from './types';

/** Freehand drawing with the pen, the highlighter and the reed pen. */

/** Resting this long at the end of a stroke asks for the clean shape. */
const HOLD_MS = 500;
const HOLD_PX = 4;
/** Allowed error of a stored stroke, in CSS pixels. */
const ERROR = 0.4;

const flat = (list: ToolPoint[]) => list.flatMap((p) => [p.x, p.y, p.pressure]);

/** A stroke in world units as an element: its points are stored relative to its box. */
function toElement(draft: PenEl, pts: number[]): PenEl {
  const at: Pt[] = [];
  for (let i = 0; i < pts.length; i += 3) at.push({ x: pts[i], y: pts[i + 1] });
  const box = pointsBox(at);
  return { ...draft, ...box, pts: pts.map((v, i) => (i % 3 === 0 ? v - box.x : i % 3 === 1 ? v - box.y : v)) };
}

export function penTool(surface: Surface): ToolHandler {
  const { editor } = surface;
  let draft: PenEl | null = null;
  let pts: number[] = [];
  let timer = 0;
  /** Where the pointer has been resting since the timer started. */
  let rest: ToolPoint | null = null;
  let clean: Clean | null = null;

  const reset = () => {
    window.clearTimeout(timer);
    draft = rest = clean = null;
    pts = [];
    surface.redraw();
  };

  const stroke = () => toElement(draft!, streamline(pts, Math.min(2, surface.px(ERROR)), draft!.strokeWidth));

  function held() {
    if (!draft || clean || !rest) return;
    const found = recognize(streamline(pts, Math.min(2, surface.px(ERROR)), draft.strokeWidth));
    if (!found) return;
    clean = cleanShape(surface, draft, pts, found, rest);
    surface.animate(clean.morphing);
  }

  function watch(p: ToolPoint) {
    if (rest && Math.hypot(p.sx - rest.sx, p.sy - rest.sy) < HOLD_PX) return;
    rest = p;
    window.clearTimeout(timer);
    // Calligraphers rest at the end of a letter on purpose, and a highlighter marks things that are there already.
    if (draft?.mode === 'pen') timer = window.setTimeout(held, HOLD_MS);
  }

  function commit() {
    if (!draft) return;
    const ink = stroke();
    place(editor, ink);
    if (!clean) return;
    // Two steps: the first undo brings the ink back, the second removes it.
    const s = editor.getState();
    const shape: El = { ...clean.el(), z: ink.z };
    s.begin();
    s.remove([ink.id]);
    s.put(rehomed(s, [shape]));
    s.end();
  }

  return {
    id: 'pen',
    cursor() {
      const { brush, camera } = editor.getState();
      const wide = brush.penMode === 'marker' ? 5 : brush.penMode === 'reed' ? 3 : 1.25;
      const r = Math.min(30, Math.max(2, (brush.penWidth * wide * camera.z) / 2));
      const c = Math.ceil(r + 2);
      const ring = `<svg xmlns='http://www.w3.org/2000/svg' width='${c * 2}' height='${c * 2}'><circle cx='${c}' cy='${c}' r='${r}' fill='${brush.penColor}' fill-opacity='${r > 6 ? 0.25 : 1}' stroke='white' stroke-width='1'/></svg>`;
      return `url("data:image/svg+xml,${encodeURIComponent(ring)}") ${c} ${c}, crosshair`;
    },
    down(e) {
      draft = makeEl(editor, 'pen', { x: 0, y: 0, w: 0, h: 0 });
      pts = flat(e.trail);
      watch(e.at);
      surface.redraw();
    },
    move(e: ToolEvent) {
      if (!draft) return;
      if (clean) clean.pull(e.at);
      else {
        pts.push(...flat(e.trail));
        watch(e.at);
      }
      surface.redraw();
    },
    up(e) {
      if (!draft) return;
      if (!clean) pts.push(...flat(e.trail));
      commit();
      reset();
    },
    cancel: reset,
    leave: reset,
    overlay() {
      if (!draft) return null;
      if (clean) return { ops: clean.ops() };
      return { ops: opsFor({ ...draft, pts: [...pts, ...flat(surface.predicted())] }, surface.view()) };
    },
  };
}
