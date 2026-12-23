import { contentBox, fitAll } from '../../actions';
import { readFromTop } from '../../commands/view';
import type { Editor } from '../../store';

/** Smaller than this the texts of a board cannot be read, so it opens like a page instead. */
const READABLE = 0.35;
/** Filling the width has to make them this much bigger to be worth hiding the rest of the board. */
const WORTH = 1.4;

/**
 * Shows a board that arrives from storage or the network as a whole, once.
 * A board somebody starts to draw on, or a view that was set already, stays.
 */
export function openWell(editor: Editor): () => void {
  const first = editor.getState().camera;
  const tryOnce = (): boolean => {
    const s = editor.getState();
    if (s.camera !== first || s.canUndo) return true;
    if (s.viewport.w < 2 || !contentBox(editor)) return false;
    fitAll(editor);
    const whole = editor.getState().camera;
    if (whole.z >= READABLE) return true;
    readFromTop(editor);
    if (editor.getState().camera.z < whole.z * WORTH) editor.getState().setCamera(whole);
    return true;
  };
  if (tryOnce()) return () => {};
  const stop = editor.subscribe(() => {
    if (!tryOnce()) return;
    stop();
  });
  return stop;
}
