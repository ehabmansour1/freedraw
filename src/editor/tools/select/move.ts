import { boundsOf } from '@/engine/geometry';
import type { El, FrameEl, Pt } from '@/engine/types';
import { copiesOf } from '../../actions/insert';
import { frameAt, movingSet, moveAll, rehomed, resolver } from '../../actions/units';
import { NO_SNAP, SNAP_PX, snapBox, snapTargets, type Snap } from '../../snap';
import { getEl, type Editor } from '../../store';
import type { Surface } from '../../pointer/surface';
import { snapOps, targetOp } from '../marks';
import type { ToolEvent } from '../types';
import type { Drag } from './drag';

const current = (editor: Editor, ids: Iterable<string>) => [...ids].flatMap((id) => getEl(editor.getState(), id) ?? []);

/** Dragging the selection. With Alt pressed at the start, copies are dragged and the originals stay. */
export function startMove(surface: Surface, from: Pt, copy: boolean): Drag {
  const { editor } = surface;
  let s = editor.getState();
  if (copy) {
    const copies = copiesOf(s, s.selection, { x: 0, y: 0 });
    s.put([...copies.values()]);
    s.select(s.selection.flatMap((id) => copies.get(id)?.id ?? []));
    s = editor.getState();
  }
  const ids = movingSet(s, s.selection);
  const list = current(editor, ids);
  const resolve = resolver(s);
  const box = boundsOf(list.filter((el) => el.type !== 'line' || (!el.start && !el.end)), resolve);
  const targets = snapTargets(s, ids);
  const loose = list.some((el) => el.type !== 'frame');
  let snap: Snap = NO_SNAP;
  let home: FrameEl | null = null;

  return {
    move(e: ToolEvent) {
      const now = editor.getState();
      let dx = e.at.x - from.x;
      let dy = e.at.y - from.y;
      if (e.mods.shift) {
        if (Math.abs(dx) > Math.abs(dy)) dy = 0;
        else dx = 0;
      }
      snap = NO_SNAP;
      if (box && now.snap && !e.mods.mod) {
        snap = snapBox({ ...box, x: box.x + dx, y: box.y + dy }, targets, surface.px(SNAP_PX));
        // An axis that Shift holds must not move at all.
        if (!e.mods.shift || dx) dx += snap.dx;
        if (!e.mods.shift || dy) dy += snap.dy;
      }
      now.put(moveAll(list, dx, dy, resolve));
      home = box && loose ? frameAt(now, { ...box, x: box.x + dx, y: box.y + dy }) : null;
      if (home && ids.has(home.id)) home = null;
      surface.redraw();
    },
    drop() {
      const now = editor.getState();
      const moved = current(editor, ids);
      const known = new Set<El>(moved);
      now.put(rehomed(now, moved).filter((el) => !known.has(el)));
    },
    ops() {
      const { theme } = editor.getState();
      return [...(home ? [targetOp(home, theme, surface.px)] : []), ...snapOps(snap, theme, surface.px)];
    },
    cursor: 'grabbing',
  };
}
