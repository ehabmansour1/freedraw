import { makeEl } from '../actions/make';
import type { Surface } from '../pointer/surface';
import { boxTool } from './draw-box';
import { finish, place } from './finish';

/** Sticky notes. They open for typing at once, because an empty note says nothing. */
export const noteTool = (surface: Surface) =>
  boxTool(surface, {
    id: 'note',
    cursor: 'crosshair',
    make: (box) => makeEl(surface.editor, 'note', box),
    size: { w: 190, h: 130 },
    done(el) {
      // Creating the note and writing on it are one step back; the text editor ends it.
      surface.editor.getState().begin();
      place(surface.editor, el);
      finish(surface.editor, [el.id]);
      surface.edit({ id: el.id, field: 'title' });
    },
  });
