import { lassoContains } from '@/engine/geometry';
import type { Pt } from '@/engine/types';
import { expandGroups } from '../actions/arrange';
import { resolver } from '../actions/units';
import { els } from '../store';
import type { Surface } from '../pointer/surface';
import { accent, path } from './marks';
import type { ToolHandler } from './types';

/** Selecting by drawing a loop around things. Shift adds to what is selected. */
export function lassoTool(surface: Surface): ToolHandler {
  const { editor } = surface;
  let loop: Pt[] = [];
  const reset = () => {
    loop = [];
    surface.redraw();
  };
  return {
    id: 'lasso',
    cursor: 'crosshair',
    down(e) {
      loop = [e.at];
    },
    move(e) {
      if (!loop.length) return;
      loop.push(...e.trail);
      surface.redraw();
    },
    up(e) {
      const s = editor.getState();
      const resolve = resolver(s);
      const ids = els(s).filter((el) => !el.locked && lassoContains(loop, el, resolve)).map((el) => el.id);
      const kept = e.mods.shift ? s.selection : [];
      reset();
      // With something caught, the next thing people do is move it.
      s.set({ selection: [...new Set([...kept, ...expandGroups(editor, ids)])], tool: ids.length && !s.toolLocked ? 'select' : s.tool });
    },
    cancel: reset,
    leave: reset,
    overlay() {
      if (loop.length < 2) return null;
      const color = accent(editor.getState().theme);
      const { px } = surface;
      return {
        ops: [
          { t: 'path', d: `${path(...loop)} Z`, fill: color, alpha: 0.08 },
          { t: 'path', d: path(...loop), stroke: color, sw: px(1.5), cap: 'round', dash: [px(5), px(5)] },
        ],
      };
    },
  };
}
