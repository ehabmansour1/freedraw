import { contentBox } from '../../actions';
import { firstLook } from '../../actions/camera';
import type { Editor } from '../../store';

/**
 * Shows a board that arrives from storage or the network so that it can be
 * read, once. A board somebody starts to work on, or a view that was set
 * already, stays.
 */
export function openWell(editor: Editor): () => void {
  const first = editor.getState().camera;
  const tryOnce = (): boolean => {
    const s = editor.getState();
    if (s.camera !== first || s.canUndo) return true;
    if (s.viewport.w < 2 || !contentBox(editor)) return false;
    firstLook(editor);
    return true;
  };
  if (tryOnce()) return () => {};

  // The first thing somebody makes must not be taken for a board that arrives:
  // it would jump away from the pointer. So the waiting ends before a tool acts.
  // Readers make nothing, and what they move is seen by the camera.
  const begun = () => {
    const { viewport, mode } = editor.getState();
    if (viewport.w >= 2 && mode === 'edit') stop();
  };
  const unsubscribe = editor.subscribe(() => {
    if (tryOnce()) stop();
  });
  window.addEventListener('pointerdown', begun, true);
  window.addEventListener('keydown', begun, true);
  const stop = () => {
    unsubscribe();
    window.removeEventListener('pointerdown', begun, true);
    window.removeEventListener('keydown', begun, true);
  };
  return stop;
}
