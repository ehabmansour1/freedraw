import { opsFor } from '@/engine/render';
import type { Box, El } from '@/engine/types';
import { NO_SNAP, SNAP_PX, snapEdges, snapTargets, type Snap } from '../snap';
import type { Tool } from '../store';
import type { Surface } from '../pointer/surface';
import { snapOps } from './marks';
import type { ToolEvent, ToolHandler } from './types';

export interface BoxTool {
  id: Tool;
  cursor: string;
  /** A new element for a box. Called once per drawing. */
  make(box: Box): El;
  /** Size of an element that is placed with a single click. */
  size: { w: number; h: number };
  done(el: El, e: ToolEvent, dragged: boolean): void;
}

const SLOP = 5;

/** Box between two corners. Shift gives equal sides, Alt starts from the middle. */
export function boxBetween(a: { x: number; y: number }, b: { x: number; y: number }, mods: ToolEvent['mods']): Box {
  let dx = b.x - a.x;
  let dy = b.y - a.y;
  if (mods.shift) {
    const side = Math.max(Math.abs(dx), Math.abs(dy));
    dx = side * (Math.sign(dx) || 1);
    dy = side * (Math.sign(dy) || 1);
  }
  const from = mods.alt ? { x: a.x - dx, y: a.y - dy } : a;
  const to = { x: a.x + dx, y: a.y + dy };
  return { x: Math.min(from.x, to.x), y: Math.min(from.y, to.y), w: Math.abs(to.x - from.x), h: Math.abs(to.y - from.y) };
}

/** A tool that draws something with a width and a height: pull a corner, or click for the usual size. */
export function boxTool(surface: Surface, o: BoxTool): ToolHandler {
  const { editor } = surface;
  let first: ToolEvent | null = null;
  let draft: El | null = null;
  let targets: Box[] = [];
  let snap: Snap = NO_SNAP;

  const reset = () => {
    first = draft = null;
    snap = NO_SNAP;
    surface.redraw();
  };

  return {
    id: o.id,
    cursor: o.cursor,
    down(e) {
      first = e;
      targets = snapTargets(editor.getState(), new Set());
    },
    move(e) {
      if (!first) return;
      if (!draft && Math.hypot(e.at.sx - first.at.sx, e.at.sy - first.at.sy) < SLOP) return;
      const at = { x: e.at.x, y: e.at.y };
      snap = NO_SNAP;
      if (editor.getState().snap && !e.mods.mod && !e.mods.shift) {
        snap = snapEdges(boxBetween(first.at, at, e.mods), at, targets, surface.px(SNAP_PX));
        at.x += snap.dx;
        at.y += snap.dy;
      }
      const box = boxBetween(first.at, at, e.mods);
      draft = { ...(draft ?? o.make(box)), ...box };
      surface.redraw();
    },
    up(e) {
      const dragged = !!draft && draft.w + draft.h > surface.px(SLOP * 2);
      const { w, h } = o.size;
      const el = dragged ? draft : first && o.make({ x: first.at.x - w / 2, y: first.at.y - h / 2, w, h });
      reset();
      if (el) o.done(el, e, dragged);
    },
    cancel: reset,
    leave: reset,
    overlay() {
      if (!draft) return null;
      return { ops: [...opsFor(draft, surface.view()), ...snapOps(snap, editor.getState().theme, surface.px)] };
    },
  };
}
