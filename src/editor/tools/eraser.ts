import { segmentHitsEl } from '@/engine/geometry';
import type { Pt } from '@/engine/types';
import { expandGroups } from '../actions/arrange';
import { resolver } from '../actions/units';
import { els } from '../store';
import type { CanvasTool, Surface } from '../pointer/surface';
import { accent, circlePath } from './marks';
import { hitTop } from './pick';
import type { ToolEvent } from './types';

const RADIUS = 9;

/** Takes away whole elements. What it touches fades and is removed when the button is let go. */
export function eraserTool(surface: Surface): CanvasTool {
  const { editor } = surface;
  let gone = new Set<string>();
  let last: Pt | null = null;
  /** Where the ring is drawn; null when the pointer is somewhere else. */
  let ring: Pt | null = null;
  let moved = false;

  const add = (ids: string[]) => {
    if (!ids.length) return;
    const s = editor.getState();
    gone = new Set([...gone, ...expandGroups(editor, ids).filter((id) => !s.base[id]?.locked)]);
    surface.setFaded(gone);
  };

  function rub(e: ToolEvent) {
    const s = editor.getState();
    const resolve = resolver(s);
    const tol = surface.px(RADIUS * 0.6);
    // A lane is only in the way: erasing across its border must not take it along.
    const list = els(s).filter((el) => !gone.has(el.id) && !el.locked && el.type !== 'frame');
    const hit = new Set<string>();
    for (const p of e.trail) {
      const from = last ?? p;
      for (const el of list) if (!hit.has(el.id) && segmentHitsEl(from, p, el, tol, resolve)) hit.add(el.id);
      last = p;
    }
    add([...hit]);
    ring = e.at;
    surface.redraw();
  }

  const reset = () => {
    gone = new Set();
    last = null;
    moved = false;
    surface.setFaded(gone);
    surface.redraw();
  };

  return {
    id: 'eraser',
    cursor: 'none',
    down(e) {
      rub(e);
    },
    move(e) {
      moved = true;
      rub(e);
    },
    up(e) {
      rub(e);
      const s = editor.getState();
      if (!moved && !gone.size) {
        const frame = hitTop(s, e.at, surface.reach(), { test: (el) => el.type === 'frame' });
        if (frame) add([frame.id]);
      }
      const ids = [...gone];
      reset();
      if (e.pointer === 'touch') ring = null;
      if (ids.length) s.remove(ids);
    },
    hover(e) {
      ring = e.at;
      surface.redraw();
    },
    out() {
      ring = null;
      surface.redraw();
    },
    cancel: reset,
    leave() {
      ring = null;
      reset();
    },
    overlay() {
      if (!ring) return null;
      return { ops: [{ t: 'path', d: circlePath(ring, surface.px(RADIUS)), stroke: accent(editor.getState().theme), sw: surface.px(1.25) }] };
    },
  };
}
