import { els, type Editor } from '@/editor/store';
import { mirrorEl } from '@/engine/mirror';
import { sameContent } from '@/sync/merge';
import type { VersionContent } from '@/sync/types';

/**
 * Makes the board look like an older version again. These are ordinary edits:
 * one undo step here, and for everybody else as if it had been drawn by hand.
 */
export function restoreVersion(editor: Editor, { elements, settings }: VersionContent) {
  const s = editor.getState();
  const wanted = new Set(elements.map((el) => el.id));
  const comparable = settings.baseLang === s.settings.baseLang;
  const changed = elements.filter((el) => !comparable || !s.base[el.id] || !sameContent(el, s.base[el.id]));
  s.begin();
  s.select([]);
  s.remove(els(s).filter((el) => !wanted.has(el.id)).map((el) => el.id));
  // Removing a box lets go of the arrows that pointed at it, so the older arrows come last.
  s.put(settings.baseLang === s.viewLang ? changed : changed.map((el) => mirrorEl(el)));
  s.end();
}
