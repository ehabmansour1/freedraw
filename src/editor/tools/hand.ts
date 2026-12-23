import type { Camera } from '@/engine/types';
import { linkAt, openLink } from './links';
import type { Surface } from '../pointer/surface';
import type { ToolEvent, ToolHandler } from './types';

const SLOP = 5;

/** Moves the board under the pointer. A click follows a link, so readers of a board can use them too. */
export function handTool({ editor, px, coarse }: Surface): ToolHandler {
  let from: { e: ToolEvent; camera: Camera } | null = null;
  return {
    id: 'hand',
    cursor: () => (from ? 'grabbing' : 'grab'),
    down(e) {
      from = { e, camera: editor.getState().camera };
    },
    move(e) {
      if (!from) return;
      const { camera: c, e: first } = from;
      editor.getState().setCamera({ ...c, x: c.x - (e.at.sx - first.at.sx) / c.z, y: c.y - (e.at.sy - first.at.sy) / c.z });
    },
    up(e) {
      const link = from && Math.hypot(e.at.sx - from.e.at.sx, e.at.sy - from.e.at.sy) < SLOP && linkAt(editor.getState(), e.at, px, coarse());
      from = null;
      if (link) openLink(link);
    },
    cancel() {
      from = null;
    },
  };
}
