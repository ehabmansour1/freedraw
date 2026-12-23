import type { El } from '@/engine/types';
import { rehomed } from '../actions/units';
import type { Editor } from '../store';

/** Puts a freshly drawn element on the board, in the frame under it, as one undo step. */
export function place(editor: Editor, el: El) {
  const s = editor.getState();
  s.put(rehomed(s, [el]));
}

/** After drawing one element the select tool comes back with it, unless the tool is locked. */
export function finish(editor: Editor, ids: string[]) {
  const { toolLocked, set } = editor.getState();
  set(toolLocked ? { selection: [] } : { tool: 'select', selection: ids });
}
