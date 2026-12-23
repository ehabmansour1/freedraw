import { getEl, type Editor } from '../store';

/**
 * Typing is one undo step from opening a text until leaving it. Whoever opens
 * or closes a text only sets `editing`; this puts things in order afterwards.
 */
export function listenTyping(editor: Editor): () => void {
  return editor.subscribe((s, old) => {
    const was = old.editing;
    // Going from the heading of a box to its details is still the same visit.
    if (!was || s.editing?.id === was.id) return;
    const el = getEl(s, was.id);
    // An empty text cannot be seen, so nobody could ever find it again.
    if (el?.type === 'text' && !el.text.ar.trim() && !el.text.en.trim()) s.remove([el.id]);
    s.end();
  });
}
