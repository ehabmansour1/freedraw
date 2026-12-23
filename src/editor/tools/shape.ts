import { makeEl } from '../actions/make';
import type { Surface } from '../pointer/surface';
import { boxTool } from './draw-box';
import { finish, place } from './finish';

/** Every kind of box: the brush decides which one. */
export const shapeTool = (surface: Surface) =>
  boxTool(surface, {
    id: 'shape',
    cursor: 'crosshair',
    make: (box) => makeEl(surface.editor, 'shape', box),
    size: { w: 180, h: 96 },
    done(el) {
      place(surface.editor, el);
      finish(surface.editor, [el.id]);
    },
  });
