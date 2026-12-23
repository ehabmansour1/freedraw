import { paintOps, paintPaper, type ImageSource } from '@/engine/canvas';
import { drawAngle, opsFor, paintedBox, type RenderCtx } from '@/engine/render';
import { tuneText } from '@/engine/text';
import type { Box, El, LineEl } from '@/engine/types';
import { els, type EditorState } from '../store';
import { renderCtx } from './context';

/**
 * Paints the board. The whole visible part is painted again on every change,
 * which is cheap as long as the drawing of each element is remembered. The
 * engine remembers it per element object, and moving makes new objects, so this
 * layer notices plain moves and paints the old drawing at the new place. That
 * is what keeps dragging a thousand elements smooth.
 */

/** One per element: the drawing that is used, and how far the element has moved since it was made. */
interface Stand {
  /** The element as it is now. */
  now: El;
  /** The one whose drawing is used. */
  el: El;
  dx: number;
  dy: number;
}

/** Fields that do not change how an element looks, apart from its place. */
const PLACE = new Set(['x', 'y', 'z', 'version', 'nonce', 'updated', 'frame', 'groups', 'locked', 'link']);
/** Mirroring a line makes new arrays and bindings each time, so these are compared by value. */
const BY_VALUE = new Set(['pts', 'start', 'end']);

const equal = (a: unknown, b: unknown): boolean => {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  const [p, q] = [Object.values(a), Object.values(b)];
  return p.length === q.length && p.every((v, i) => v === q[i]);
};

function onlyMoved(a: El, b: El): boolean {
  if (a.type !== b.type) return false;
  for (const k of Object.keys(b) as (keyof El)[]) {
    if (a[k] === b[k] || PLACE.has(k)) continue;
    if (b.type !== 'line' || !BY_VALUE.has(k) || !equal(a[k], b[k])) return false;
  }
  return true;
}

const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;

/** How visible things are that the eraser is about to take away. */
const FADED = 0.22;

export interface SceneView {
  state: EditorState;
  dpr: number;
  images: ImageSource;
  /** Elements shown faintly, because the eraser has touched them. */
  faded: ReadonlySet<string>;
}

export class SceneLayer {
  private readonly stands = new Map<string, Stand>();
  private last: El[] = [];

  /** Compares the board with the one painted before and remembers what has only moved. */
  private track(list: El[]) {
    if (list === this.last) return;
    this.last = list;
    const { stands } = this;
    for (const el of list) {
      const s = stands.get(el.id);
      if (!s) stands.set(el.id, { now: el, el, dx: 0, dy: 0 });
      else if (s.now !== el) {
        if (onlyMoved(s.now, el)) {
          s.dx = el.x - s.el.x;
          s.dy = el.y - s.el.y;
        } else {
          s.el = el;
          s.dx = s.dy = 0;
        }
        s.now = el;
      }
    }
    if (stands.size === list.length) return;
    const here = new Set(list.map((el) => el.id));
    for (const id of stands.keys()) if (!here.has(id)) stands.delete(id);
  }

  /** A line has moved as a whole when everything that decides its route has moved the same way. */
  private lineStand(own: Stand, line: LineEl, ctx: RenderCtx): RenderCtx | null {
    const a = line.start && this.stands.get(line.start.id);
    const b = line.end && this.stands.get(line.end.id);
    const { dx, dy } = a ?? b ?? own;
    if (!dx && !dy) return null;
    const along = (s: Stand | null | undefined) => !s || (near(s.dx, dx) && near(s.dy, dy));
    // Its own points only matter where an end is free or the line has a middle.
    if (!along(a) || !along(b) || ((!a || !b || line.pts.length > 4) && !along(own))) return null;
    return { ...ctx, resolve: (id) => (id === a?.now.id ? a.el : id === b?.now.id ? b.el : ctx.resolve(id)) };
  }

  paint(canvas: CanvasRenderingContext2D, { state, dpr, images, faded }: SceneView) {
    const { camera, viewport, settings, editing } = state;
    const list = els(state);
    const base = renderCtx(state);
    this.track(list);
    const scale = camera.z * dpr;
    const view: Box = { x: camera.x, y: camera.y, w: viewport.w / camera.z, h: viewport.h / camera.z };
    paintPaper(canvas, { paper: settings.paper, theme: state.theme, camera, viewport, dpr });
    canvas.save();
    tuneText(canvas);
    for (const now of list) {
      let ctx = base;
      let el = now;
      let dx = 0;
      let dy = 0;
      const stand = now.id === editing?.id ? undefined : this.stands.get(now.id);
      if (stand && now.type === 'line') {
        const moved = this.lineStand(stand, now, base);
        if (moved) {
          ctx = moved;
          ({ el } = stand);
          const lead = this.stands.get((now.start ?? now.end)?.id ?? now.id) ?? stand;
          ({ dx, dy } = lead);
        }
      } else if (stand) ({ el, dx, dy } = stand);
      const angle = drawAngle(el, ctx.lang);
      if (!isVisible(paintedBox(el, ctx), el, angle, dx, dy, view)) continue;
      canvas.setTransform(scale, 0, 0, scale, (dx - camera.x) * scale, (dy - camera.y) * scale);
      if (angle) {
        const cx = el.x + el.w / 2;
        const cy = el.y + el.h / 2;
        canvas.translate(cx, cy);
        canvas.rotate(angle);
        canvas.translate(-cx, -cy);
      }
      paintOps(canvas, opsFor(el, ctx), images, { alpha: (el.opacity / 100) * (faded.has(el.id) ? FADED : 1), detail: scale });
    }
    canvas.restore();
  }
}

function isVisible(b: Box, el: El, angle: number, dx: number, dy: number, view: Box): boolean {
  const x = view.x - dx;
  const y = view.y - dy;
  // Large letters may hang out of their box further than the usual margin.
  const more = el.type === 'text' ? el.fontSize * 0.3 : 0;
  if (!angle) return b.x - more < x + view.w && b.x + b.w + more > x && b.y - more < y + view.h && b.y + b.h + more > y;
  // Turned elements stay inside the circle around their centre.
  const cx = el.x + el.w / 2;
  const cy = el.y + el.h / 2;
  const r = more + Math.hypot(Math.max(cx - b.x, b.x + b.w - cx), Math.max(cy - b.y, b.y + b.h - cy));
  return cx - r < x + view.w && cx + r > x && cy - r < y + view.h && cy + r > y;
}
