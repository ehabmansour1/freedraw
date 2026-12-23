import { center, rotate } from '@/engine/geometry';
import type { El, Pt } from '@/engine/types';
import { frameMembers } from '../../actions/units';
import { smallest } from '../../actions/sizing';
import { NO_SNAP, SNAP_PX, snapEdges, snapTargets, type Snap } from '../../snap';
import { getEl } from '../../store';
import type { Surface } from '../../pointer/surface';
import { snapOps } from '../marks';
import type { ToolEvent } from '../types';
import { cursorOf, type Handle, type Selection } from './box';
import type { Drag } from './drag';
import { resized, scaleAll, turnAll } from './scale';

const LEAST_SCALE = 0.02;

/** Dragging one of the eight size handles. */
export function startResize(surface: Surface, sel: Selection, h: Handle, from: Pt): Drag {
  const { editor } = surface;
  const { box, angle, single } = sel;
  const c = center(box);
  const list = sel.list.filter((el) => !el.locked);
  const first = rotate(from, c, -angle);
  // The pointer rarely hits the edge exactly; the distance stays the same during the drag.
  const slip = { x: h.hx ? first.x - (h.hx > 0 ? box.x + box.w : box.x) : 0, y: h.hy ? first.y - (h.hy > 0 ? box.y + box.h : box.y) : 0 };
  const targets = angle ? [] : snapTargets(editor.getState(), new Set(list.map((el) => el.id)));
  const corner = !!h.hx && !!h.hy;
  let snap: Snap = NO_SNAP;

  const move = (e: ToolEvent) => {
    const s = editor.getState();
    const p = rotate(e.at, c, -angle);
    const at = { x: p.x - slip.x, y: p.y - slip.y };
    // Pictures and letters keep their proportions by themselves; Shift frees a picture.
    const even = single?.type === 'image' ? !e.mods.shift : single?.type === 'text' ? corner : e.mods.shift || (corner && list.some((el) => el.angle && !single));
    snap = NO_SNAP;
    if (targets.length && s.snap && !e.mods.mod && !(even && corner)) {
      const edge = { x: h.hx ? at.x : null, y: h.hy ? at.y : null };
      const now = { x: Math.min(at.x, box.x), y: Math.min(at.y, box.y), w: box.w, h: box.h };
      snap = snapEdges(h.hx && h.hy ? now : box, edge, targets, surface.px(SNAP_PX));
      at.x += snap.dx;
      at.y += snap.dy;
    }
    const size = (dir: number, v: number, lo: number, len: number) => {
      if (!dir) return len;
      if (e.mods.alt) return Math.abs(v - (lo + len / 2)) * 2 * (Math.sign(v - (lo + len / 2)) === dir ? 1 : 0);
      return dir > 0 ? v - lo : lo + len - v;
    };
    let kx = Math.max(LEAST_SCALE, size(h.hx, at.x, box.x, box.w) / (box.w || 1));
    let ky = Math.max(LEAST_SCALE, size(h.hy, at.y, box.y, box.h) / (box.h || 1));
    if (even) {
      const k = corner ? Math.max(kx, ky) : h.hx ? kx : ky;
      kx = ky = k;
    }
    const fixed = (dir: number, idle: number) => (e.mods.alt ? 0.5 : !dir ? idle : dir > 0 ? 0 : 1);
    // A box that gets narrower may need more height for its text; it grows downwards.
    const [fx, fy] = [fixed(h.hx, 0.5), fixed(h.hy, 0)];
    s.put(single ? [one(single, kx, ky, even, fx, fy)] : scaleAll(list, { x: box.x + box.w * fx, y: box.y + box.h * fy }, { kx, ky, even }, surface.view()));
    surface.redraw();
  };

  const one = (el: El, kx: number, ky: number, even: boolean, fx: number, fy: number): El => {
    const w = Math.max(el.w * kx, Math.min(el.w, smallest(el, el.w * kx).w));
    const tall = Math.max(el.h * ky, smallest(el, w).h);
    const scale = { kx: el.w ? w / el.w : 1, ky: el.h ? tall / el.h : 1, even };
    if (even && el.type !== 'text') scale.kx = scale.ky = Math.max(scale.kx, scale.ky);
    const to = { w: el.w * scale.kx, h: el.h * scale.ky };
    const about = rotate({ x: el.x + el.w * fx, y: el.y + el.h * fy }, c, angle);
    const off = rotate({ x: (fx - 0.5) * to.w, y: (fy - 0.5) * to.h }, { x: 0, y: 0 }, angle);
    return resized(el, { x: about.x - off.x - to.w / 2, y: about.y - off.y - to.h / 2, ...to }, scale, fx, fy, angle, surface.view());
  };

  return {
    move,
    drop() {
      const s = editor.getState();
      const el = single && getEl(s, single.id);
      // Resizing a frame decides anew what is in it.
      if (el?.type === 'frame') s.put(frameMembers(s, el));
    },
    ops: () => snapOps(snap, editor.getState().theme, surface.px),
    cursor: cursorOf(h, angle),
  };
}

const STEP = Math.PI / 12;

/** Dragging the handle that rotates. Shift turns in steps of 15 degrees. */
export function startTurn(surface: Surface, sel: Selection, from: Pt): Drag {
  const { editor } = surface;
  const list = sel.list.filter((el) => !el.locked);
  const c = center(sel.box);
  const angleTo = (p: Pt) => Math.atan2(p.y - c.y, p.x - c.x);
  const first = angleTo(from);
  const own = sel.single?.angle ?? 0;
  return {
    move(e) {
      let by = angleTo(e.at) - first;
      if (e.mods.shift) by = Math.round((own + by) / STEP) * STEP - own;
      editor.getState().put(turnAll(list, c, by));
      surface.redraw();
    },
    cursor: 'grabbing',
  };
}
