import type { Lang } from '@/engine/types';
import type { Editor } from '../../store';

const surfaces = new WeakMap<Editor, HTMLElement>();

/** Tells the language switch where the canvas of an editor is. Returns the way back. */
export function registerSurface(editor: Editor, el: HTMLElement) {
  surfaces.set(editor, el);
  return () => void surfaces.delete(editor);
}

const MS = 250;
const SLIDE = 26;

/**
 * Shows the board in the other language. The layout mirrors, so the old picture
 * slides towards its new reading side while it fades, over the new one that is
 * already in place. The change itself is immediate: pressing twice is safe.
 */
export function showBoardIn(editor: Editor, lang: Lang) {
  const s = editor.getState();
  if (lang === s.viewLang) return;
  const surface = surfaces.get(editor);
  const sheet = surface?.querySelector('canvas');
  if (!surface || !sheet?.width || matchMedia('(prefers-reduced-motion: reduce)').matches) return s.setViewLang(lang);

  const old = document.createElement('canvas');
  old.width = sheet.width;
  old.height = sheet.height;
  old.getContext('2d')?.drawImage(sheet, 0, 0);
  Object.assign(old.style, { position: 'absolute', inset: '0', inlineSize: '100%', blockSize: '100%', pointerEvents: 'none' });
  surface.append(old);
  s.setViewLang(lang);

  const side = lang === 'en' ? -1 : 1;
  const timing: KeyframeAnimationOptions = { duration: MS, easing: 'cubic-bezier(0.3, 0, 0.3, 1)' };
  sheet.animate({ transform: [`translateX(${-side * SLIDE}px)`, 'none'] }, timing);
  const fade = old.animate({ opacity: [1, 0], transform: ['none', `translateX(${side * SLIDE}px)`] }, timing);
  fade.onfinish = fade.oncancel = () => old.remove();
}
