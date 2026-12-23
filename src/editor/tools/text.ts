import type { Pt } from '@/engine/types';
import { makeEl } from '../actions/make';
import { fitted, heldSide } from '../actions/sizing';
import type { Surface } from '../pointer/surface';
import { boxBetween } from './draw-box';
import { finish, place } from './finish';
import { line, boxPath, accent } from './marks';
import { hitTop } from './pick';
import { textAt } from './text-target';
import type { ToolEvent, ToolHandler } from './types';

/** Creates an empty text whose first line starts at a point, and opens it. `width` makes it wrap. */
export function startText(surface: Surface, at: Pt, width?: number) {
  const { editor } = surface;
  const s = editor.getState();
  const lang = s.viewLang;
  const el = fitted(makeEl(editor, 'text', { x: at.x, y: at.y, w: width ?? 1, h: 1 }, { autoWidth: !width }), lang);
  // Closed by the text editor, so that creating and typing are one step back.
  s.begin();
  place(editor, width ? { ...el, x: at.x, y: at.y } : { ...el, x: at.x - el.w * heldSide(el, lang), y: at.y - el.h / 2 });
  finish(editor, [el.id]);
  surface.edit({ id: el.id, field: 'text' });
}

const SLOP = 8;

/** Click to write, or pull a box for text that wraps. A click on something with text edits that. */
export function textTool(surface: Surface): ToolHandler {
  const { editor } = surface;
  let first: ToolEvent | null = null;
  let last: ToolEvent | null = null;

  const pulled = () => !!first && !!last && Math.abs(last.at.sx - first.at.sx) > SLOP * 2;
  const reset = () => {
    first = last = null;
    surface.redraw();
  };

  return {
    id: 'text',
    cursor: 'text',
    down(e) {
      first = e;
    },
    move(e) {
      if (!first) return;
      last = e;
      surface.redraw();
    },
    up(e) {
      const from = first;
      const wide = pulled();
      reset();
      if (!from) return;
      if (wide) {
        const box = boxBetween(from.at, e.at, { shift: false, alt: false, mod: false });
        return startText(surface, box, box.w);
      }
      const s = editor.getState();
      const el = hitTop(s, from.at, surface.reach(), { test: (o) => o.type !== 'line' });
      const target = el && textAt(el, from.at, surface.view());
      if (!target) return startText(surface, from.at);
      finish(editor, [target.id]);
      surface.edit(target);
    },
    cancel: reset,
    leave: reset,
    overlay() {
      if (!first || !last || !pulled()) return null;
      const box = boxBetween(first.at, last.at, { shift: false, alt: false, mod: false });
      return { ops: [line(boxPath(box), accent(editor.getState().theme), surface.px(1), { dash: [surface.px(4), surface.px(4)] })] };
    },
  };
}
