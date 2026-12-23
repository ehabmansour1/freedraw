import type { Camera, Pt } from '@/engine/types';
import { MAX_ZOOM, MIN_ZOOM, type Editor } from '../store';

/** Two fingers move and zoom the board; a short tap with two or three undoes or redoes. */

const TAP_MS = 300;
const TAP_PX = 8;
/** The distance between the fingers has to change this much before the zoom reacts, so that moving stays steady. */
const ZOOM_PX = 9;

const between = (a: Pt, b: Pt) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) });

export interface Fingers {
  down(id: number, at: Pt, time: number): void;
  move(id: number, at: Pt): void;
  /** Returns the number of fingers of a tap once the last one is lifted, otherwise 0. */
  up(id: number, time: number): number;
  readonly count: number;
  reset(): void;
}

export function fingers(editor: Editor): Fingers {
  const now = new Map<number, Pt>();
  const first = new Map<number, Pt>();
  let began = 0;
  let most = 0;
  let still = true;
  let start: { c: ReturnType<typeof between>; camera: Camera; zooming: boolean } | null = null;

  const pair = () => {
    const [a, b] = now.values();
    return a && b ? between(a, b) : null;
  };
  const restart = () => {
    const c = pair();
    start = c && { c, camera: editor.getState().camera, zooming: false };
  };
  const reset = () => {
    now.clear();
    first.clear();
    most = 0;
    still = true;
    start = null;
  };

  return {
    down(id, at, time) {
      if (!now.size) began = time;
      now.set(id, at);
      first.set(id, at);
      most = Math.max(most, now.size);
      restart();
    },
    move(id, at) {
      if (!now.has(id)) return;
      now.set(id, at);
      const from = first.get(id)!;
      if (still && Math.hypot(at.x - from.x, at.y - from.y) <= TAP_PX) return;
      if (still) {
        still = false;
        return restart();
      }
      const c = pair();
      if (!start || !c) return;
      if (!start.zooming && Math.abs(c.d - start.c.d) > ZOOM_PX) start = { c, camera: editor.getState().camera, zooming: true };
      const { camera, c: was, zooming } = start;
      const z = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zooming ? (camera.z * c.d) / was.d : camera.z));
      // The place between the fingers stays between the fingers.
      const world = { x: camera.x + was.x / camera.z, y: camera.y + was.y / camera.z };
      editor.getState().setCamera({ x: world.x - c.x / z, y: world.y - c.y / z, z });
    },
    up(id, time) {
      now.delete(id);
      if (now.size) {
        // The finger that stays does not take over: lifting two at once would make the board jump.
        start = null;
        return 0;
      }
      const taps = still && time - began < TAP_MS ? most : 0;
      reset();
      return taps;
    },
    get count() {
      return now.size;
    },
    reset,
  };
}
