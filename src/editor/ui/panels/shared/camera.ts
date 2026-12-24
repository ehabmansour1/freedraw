import type { Box, Camera } from '@/engine/types';
import { MAX_ZOOM, MIN_ZOOM, type Editor } from '@/editor/store';

/** Camera moves that a reader can follow: search results, slides, the eagle eye. */

export interface Size {
  w: number;
  h: number;
}

export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

const clampZoom = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));

/** Camera that shows a box in the middle of the part of the screen that is free. */
export function cameraFor(box: Box, view: Size, o: { inset?: Partial<Insets> | number; maxZoom?: number } = {}): Camera {
  const i = typeof o.inset === 'object' ? o.inset : { top: o.inset, right: o.inset, bottom: o.inset, left: o.inset };
  const [top, right, bottom, left] = [i.top ?? 0, i.right ?? 0, i.bottom ?? 0, i.left ?? 0];
  const w = Math.max(40, view.w - left - right);
  const h = Math.max(40, view.h - top - bottom);
  const z = clampZoom(Math.min(w / Math.max(box.w, 1), h / Math.max(box.h, 1), o.maxZoom ?? MAX_ZOOM));
  return { x: box.x + box.w / 2 - (left + w / 2) / z, y: box.y + box.h / 2 - (top + h / 2) / z, z };
}

/** What the camera sees, in world units. */
export const viewBox = (c: Camera, view: Size): Box => ({ x: c.x, y: c.y, w: view.w / c.z, h: view.h / c.z });

/** How strongly a long flight zooms out on its way. */
const RHO = 1.25;

export interface Flight {
  /** Length as people feel it: far or much closer takes longer. */
  length: number;
  at(t: number): Camera;
}

/**
 * The smoothest path between two views (van Wijk and Nuij, 2003): it zooms out a
 * little while crossing a long distance, so the reader keeps the overview.
 */
export function flight(from: Camera, to: Camera, view: Size): Flight {
  const a = viewBox(from, view);
  const b = viewBox(to, view);
  const [ax, ay] = [a.x + a.w / 2, a.y + a.h / 2];
  const [bx, by] = [b.x + b.w / 2, b.y + b.h / 2];
  const d = Math.hypot(bx - ax, by - ay);
  const place = (k: number, w: number): Camera => {
    const z = view.w / w;
    return { x: ax + (bx - ax) * k - w / 2, y: ay + (by - ay) * k - view.h / z / 2, z };
  };
  if (d < 1e-3 * a.w) {
    const s = Math.log(b.w / a.w);
    return { length: Math.abs(s) / RHO, at: (t) => (t >= 1 ? to : place(t, a.w * Math.exp(s * t))) };
  }
  const r2 = RHO * RHO;
  const turn = (sign: 1 | -1, w: number) => {
    const q = (b.w * b.w - a.w * a.w + sign * r2 * r2 * d * d) / (2 * w * r2 * d);
    return Math.log(Math.sqrt(q * q + 1) - q);
  };
  const r0 = turn(1, a.w);
  const length = (turn(-1, b.w) - r0) / RHO;
  return {
    length: Math.abs(length),
    at(t) {
      if (t >= 1) return to;
      const s = RHO * t * length + r0;
      return place((a.w / (r2 * d)) * (Math.cosh(r0) * Math.tanh(s) - Math.sinh(r0)), (a.w * Math.cosh(r0)) / Math.cosh(s));
    },
  };
}

export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

const running = new WeakMap<Editor, () => void>();
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (2 - 2 * t) ** 3 / 2);

/**
 * Moves the camera to `to`. Any other camera change on the way, such as the
 * reader scrolling, wins and ends the flight, and so does the next flight.
 * `done` runs only on arrival, and `lost` only when something else came first.
 */
export function glide(editor: Editor, to: Camera, o: { ms?: number; done?: () => void; lost?: () => void } = {}): () => void {
  running.get(editor)?.();
  const { camera: from, viewport } = editor.getState();
  if (calm() || viewport.w < 2) {
    editor.getState().setCamera(to);
    o.done?.();
    return () => {};
  }
  const path = flight(from, to, viewport);
  const ms = o.ms ?? Math.min(1100, 260 + path.length * 260);
  let last = from;
  let start = 0;
  let frame = 0;
  const stop = () => {
    cancelAnimationFrame(frame);
    if (running.get(editor) === beaten) running.delete(editor);
  };
  const beaten = () => {
    stop();
    o.lost?.();
  };
  const step = (now: number) => {
    start ||= now;
    if (editor.getState().camera !== last) return beaten();
    const t = Math.min(1, (now - start) / ms);
    last = path.at(ease(t));
    editor.getState().setCamera(last);
    if (t < 1) frame = requestAnimationFrame(step);
    else {
      stop();
      o.done?.();
    }
  };
  frame = requestAnimationFrame(step);
  running.set(editor, beaten);
  return stop;
}

/** Brings something into view without changing the zoom more than reading needs. */
export function glideToBox(editor: Editor, box: Box, o: { inset?: Partial<Insets> | number; done?: () => void } = {}) {
  const { camera, viewport } = editor.getState();
  const inset = o.inset ?? Math.min(80, viewport.w * 0.12);
  const fits = cameraFor(box, viewport, { inset }).z;
  const wanted = Math.min(fits, Math.max(camera.z, 0.7));
  glide(editor, cameraFor(box, viewport, { inset, maxZoom: wanted }), { done: o.done });
}
