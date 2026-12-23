import { elBox } from '@/engine/geometry';
import { sceneBox } from '@/engine/render';
import type { Box, FrameEl } from '@/engine/types';
import { renderCtx } from '../paint/context';
import { els, getEl, selected, type Editor } from '../store';
import { cameraFor, glide } from '../ui/panels/shared/camera';
import { resolver } from './units';

/** Moving the view. None of this changes the drawing. */

/** Bounds of everything that is painted, or null on an empty board. */
export function contentBox(editor: Editor): Box | null {
  const s = editor.getState();
  return sceneBox(els(s), { ...renderCtx(s), hide: null });
}

/** Room for the floating bars, less of it on a phone. */
const paddingOf = (editor: Editor) => Math.min(72, editor.getState().viewport.w * 0.07);

export function fitAll(editor: Editor) {
  const box = contentBox(editor);
  if (box) editor.getState().fit(box, { padding: paddingOf(editor), maxZoom: 1.5 });
}

/** Fills the width and starts at the top, for reading a long board like a page. */
export function fitWidth(editor: Editor) {
  const box = contentBox(editor);
  if (box) editor.getState().fit(box, { padding: paddingOf(editor), maxZoom: 1.5, widthOnly: true });
}

export function fitSelection(editor: Editor) {
  const s = editor.getState();
  const box = sceneBox(selected(s), { ...renderCtx(s), hide: null });
  if (box) s.fit(box, { padding: paddingOf(editor) * 1.5, maxZoom: 2 });
}

/** Below this zoom an element cannot be read, so going to it also comes closer. */
const READABLE = 0.6;

/** Selects an element and brings it to the middle of the screen. */
export function goTo(editor: Editor, id: string) {
  const s = editor.getState();
  const el = getEl(s, id);
  if (!el) return;
  s.select([id]);
  const to = cameraFor(elBox(el, resolver(s)), s.viewport, { inset: paddingOf(editor), maxZoom: Math.max(s.camera.z, READABLE) });
  // Outside a browser there are no frames to animate in.
  if (typeof matchMedia === 'undefined') s.setCamera(to);
  else glide(editor, to);
}

/** Slides in reading order: top to bottom, then from the side where reading starts. */
export function frames(editor: Editor): FrameEl[] {
  const s = editor.getState();
  const side = s.viewLang === 'ar' ? -1 : 1;
  const list = els(s).filter((el): el is FrameEl => el.type === 'frame').sort((a, b) => a.y - b.y);
  // Frames that start at about the same height stand in one row.
  const rows: FrameEl[][] = [];
  for (const f of list) {
    const row = rows[rows.length - 1];
    if (row && f.y < row[0].y + row[0].h / 2) row.push(f);
    else rows.push([f]);
  }
  return rows.flatMap((row) => row.sort((a, b) => side * (a.x + a.w / 2 - b.x - b.w / 2)));
}
