import { contentBox, insertEls } from '@/editor/actions';
import { els, getEl, selected, type Editor, type EditorState } from '@/editor/store';
import { boundsOf, boxContains, elBox } from '@/engine/geometry';
import type { Box, El } from '@/engine/types';
import { glideToBox, type Insets, type Size } from './camera';
import { beside, freePlace } from './place';

export const boundsAmong = (list: El[]) => {
  const byId = new Map(list.map((e) => [e.id, e]));
  return boundsOf(list, (id) => byId.get(id));
};

/** Room that the bars take, and the style panel, which opens for what was added on the side where reading starts. */
function barsOf({ w }: Size): Insets {
  if (w < 720) return { top: 76, bottom: 130, left: 20, right: 20 };
  const right = document.documentElement.dir === 'rtl';
  return { top: 76, bottom: 76, left: right ? 24 : 300, right: right ? 300 : 24 };
}

/** The part of the board that nothing covers, in world units. */
function clearView({ camera: c, viewport: v }: EditorState): Box {
  const { top, bottom, left, right } = barsOf(v);
  return { x: c.x + left / c.z, y: c.y + top / c.z, w: Math.max(0, v.w - left - right) / c.z, h: Math.max(0, v.h - top - bottom) / c.z };
}

/** Moves the camera to what was just added, unless it is in full view already. */
export function showAdded(editor: Editor) {
  const s = editor.getState();
  const box = boundsAmong(selected(s));
  if (box && !boxContains(clearView(s), box)) glideToBox(editor, box, { inset: barsOf(s.viewport) });
}

/** Puts new elements on free paper, on the screen if there is room. */
export function addToBoard(editor: Editor, list: El[]) {
  const s = editor.getState();
  const size = boundsAmong(list);
  const content = contentBox(editor);
  if (size && content) {
    const taken = els(s).map((e) => ({ box: elBox(e, (id) => getEl(s, id)), frame: e.type === 'frame' }));
    insertEls(editor, list, freePlace(taken, clearView(s), size) ?? beside(content, size, s.viewLang));
  } else insertEls(editor, list);
  showAdded(editor);
}
