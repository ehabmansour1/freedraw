import { resolveLine } from '@/engine/connect';
import { opsFor } from '@/engine/render';
import type { LineEl, Pt } from '@/engine/types';
import { makeEl } from '../actions/make';
import type { Surface } from '../pointer/surface';
import { holdAt, holdOps, separate, type Hold } from './bind';
import { finish, place } from './finish';
import { stepped, withPoints } from './select/line';
import type { ToolEvent, ToolHandler } from './types';

const SLOP = 5;

/**
 * Lines and arrows. Drag from one place to another, or click for the start and
 * click again for every corner; a double click or a shape at the end finishes.
 */
export function lineTool(surface: Surface): ToolHandler {
  const { editor } = surface;
  let draft: LineEl | null = null;
  /** Points that are fixed. The moving end is not one of them. */
  let pts: Pt[] = [];
  let first: ToolEvent | null = null;
  let dragged = false;
  /** Corners are being clicked one by one. */
  let clicking = false;
  let hold: Hold | null = null;

  const reset = () => {
    draft = first = hold = null;
    pts = [];
    dragged = clicking = false;
    surface.redraw();
  };

  const find = (e: ToolEvent) => (e.mods.mod ? null : holdAt(editor.getState(), e.at, surface.px));
  const endAt = (e: ToolEvent): Pt => hold?.port ?? (e.mods.shift && pts.length ? stepped(pts[pts.length - 1], e.at) : e.at);

  function follow(e: ToolEvent) {
    hold = find(e);
    if (draft) draft = separate({ ...withPoints(draft, [...pts, endAt(e)]), end: hold?.binding ?? null });
    surface.redraw();
  }

  function commit(line: LineEl) {
    const { a, b } = resolveLine(line, surface.view().resolve);
    const visible = Math.hypot(b.x - a.x, b.y - a.y) > surface.px(4) || line.pts.length > 4;
    reset();
    if (!visible) return;
    place(editor, line);
    finish(editor, [line.id]);
  }

  return {
    id: 'line',
    cursor: 'crosshair',
    down(e) {
      first = e;
      dragged = false;
      if (draft) return;
      hold = find(e);
      const at = hold?.port ?? e.at;
      pts = [{ x: at.x, y: at.y }];
      draft = makeEl(editor, 'line', { x: at.x, y: at.y, w: 0, h: 0 }, { start: hold?.binding ?? null });
    },
    move(e) {
      if (!first || !draft) return;
      dragged ||= Math.hypot(e.at.sx - first.at.sx, e.at.sy - first.at.sy) > SLOP;
      if (dragged || clicking) follow(e);
    },
    up(e) {
      if (!first || !draft) return;
      first = null;
      if (!dragged && !clicking) {
        clicking = true;
        return surface.redraw();
      }
      follow(e);
      const at = endAt(e);
      const last = pts[pts.length - 1];
      const same = clicking && Math.hypot(at.x - last.x, at.y - last.y) < surface.px(SLOP);
      // The second click of a double click is on the corner that the first one made.
      if (same && !hold) draft = pts.length > 1 ? withPoints(draft, pts) : draft;
      if (dragged || hold || same || e.clicks === 2) return commit(draft);
      pts.push(at);
    },
    hover(e) {
      if (draft) return follow(e);
      const before = hold?.el.id;
      hold = find(e);
      if (hold || before) surface.redraw();
    },
    cancel: reset,
    leave() {
      // Switching tools in the middle of a line keeps the corners that were clicked.
      const line = draft && pts.length > 1 ? withPoints({ ...draft, end: null }, pts) : null;
      reset();
      if (line) place(editor, line);
    },
    overlay() {
      const ctx = surface.view();
      const ops = holdOps(hold, ctx.theme, surface.px);
      return { ops: draft && draft.w + draft.h > 0 ? [...opsFor(draft, ctx), ...ops] : ops };
    },
  };
}
