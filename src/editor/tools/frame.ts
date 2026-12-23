import { makeEl } from '../actions/make';
import { frameMembers } from '../actions/units';
import type { Surface } from '../pointer/surface';
import { boxTool } from './draw-box';
import { finish } from './finish';

/** Lanes and slides. A new frame lies under everything and takes in what is completely inside it. */
export const frameTool = (surface: Surface) =>
  boxTool(surface, {
    id: 'frame',
    cursor: 'crosshair',
    make: (box) => makeEl(surface.editor, 'frame', box),
    size: { w: 960, h: 540 },
    done(el) {
      if (el.type !== 'frame') return;
      const s = surface.editor.getState();
      s.begin();
      s.put([el, ...frameMembers(s, el)]);
      s.reorder([el.id], 'back');
      finish(surface.editor, [el.id]);
      surface.edit({ id: el.id, field: 'title' });
    },
  });
