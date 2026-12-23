import { contentBox, insertScene } from '@/editor/actions';
import type { Editor } from '@/editor/store';
import type { Scene } from '@/engine/types';
import { boundsAmong, showAdded } from '../shared/add';
import { beside } from '../shared/place';

/** Puts a ready drawing on the board. An empty board also takes its paper and its name. */
export function placeScene(editor: Editor, scene: Scene, title: string) {
  const s = editor.getState();
  const content = contentBox(editor);
  if (!content) {
    s.setSettings({ paper: scene.settings.paper });
    if (!s.title.trim()) s.setTitle(title);
    return insertScene(editor, scene);
  }
  const size = boundsAmong(scene.elements);
  if (!size) return;
  insertScene(editor, scene, beside(content, size, s.viewLang));
  showAdded(editor);
}
