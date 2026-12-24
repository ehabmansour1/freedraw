import type { Camera } from '@/engine/types';
import { follow, followed } from './follow';
import { linkAt, openLink } from './links';
import { pointedAt } from './pick';
import type { CanvasTool, Surface } from '../pointer/surface';
import type { ToolEvent } from './types';

const SLOP = 5;

/**
 * Moves the board under the pointer. A click follows a link, so readers of a
 * board can use them too. They also see the lines of what they point at.
 */
export function handTool({ editor, px, coarse, reach }: Surface): CanvasTool {
  let from: { e: ToolEvent; camera: Camera } | null = null;
  const reading = () => editor.getState().mode !== 'edit';
  const under = (e: ToolEvent) => pointedAt(editor.getState(), e.at, reach(), { locked: true });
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
      const still = from && Math.hypot(e.at.sx - from.e.at.sx, e.at.sy - from.e.at.sy) < SLOP;
      from = null;
      if (!still) return;
      const link = linkAt(editor.getState(), e.at, px, coarse());
      if (link) return openLink(link);
      // A finger cannot rest above the board, so a tap shows the lines and a second one lets them go.
      if (e.pointer !== 'touch' || !reading()) return;
      const el = under(e);
      follow(editor, el?.id === followed(editor).getState().id ? null : el);
    },
    hover(e) {
      if (reading()) follow(editor, under(e));
    },
    out() {
      follow(editor, null);
    },
    cancel() {
      from = null;
    },
    leave() {
      follow(editor, null);
    },
  };
}
