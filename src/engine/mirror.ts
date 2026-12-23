import type { Camera, El } from './types';

/**
 * Mirrors an element for the other reading direction. Applying it twice gives
 * the original element back, which is what lets the editor work in view space.
 *
 * Only the layout flips: handwriting, pictures and text stay readable. Lines
 * flip their geometry, because an arrow has to keep pointing at its target.
 */
export function mirrorEl<T extends El>(el: T): T {
  const x = -(el.x + el.w);
  const angle = el.angle ? -el.angle : 0;
  if (el.type !== 'line') return { ...el, x, angle };
  return {
    ...el,
    x: -el.x,
    angle,
    bend: el.bend ? -el.bend : 0,
    pts: el.pts.map((v, i) => (i % 2 || !v ? v : -v)),
    start: el.start && { ...el.start, fx: 1 - el.start.fx },
    end: el.end && { ...el.end, fx: 1 - el.end.fx },
  };
}

const cache = new WeakMap<El, El>();

/** Same as mirrorEl, remembering results so identity-based caches keep working. */
export function mirrored(el: El): El {
  let m = cache.get(el);
  if (!m) {
    m = mirrorEl(el);
    cache.set(el, m);
    cache.set(m, el);
  }
  return m;
}

/** Keeps the same content on screen when the board flips. */
export function mirrorCamera(cam: Camera, viewportW: number): Camera {
  return { x: -(cam.x + viewportW / cam.z), y: cam.y, z: cam.z };
}
