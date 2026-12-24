import { elBox } from '@/engine/geometry';
import { sceneBox } from '@/engine/render';
import { fontsVersion } from '@/engine/text';
import type { Box, El, FrameEl } from '@/engine/types';
import { renderCtx } from '../paint/context';
import { els, getEl, selected, type Editor, type EditorState } from '../store';
import { cameraFor, glide, type Insets } from '../ui/panels/shared/camera';
import { resolver } from './units';

/** Moving the view. None of this changes the drawing. */

const boxes = new WeakMap<El[], { fonts: number; names: unknown; box: Box | null }>();

/** Bounds of everything that is painted, or null on an empty board. Remembered until the drawing changes. */
export function contentBox(editor: Editor): Box | null {
  const s = editor.getState();
  const list = els(s);
  const fonts = fontsVersion();
  // The legend shows the names of the statuses.
  const names = s.settings.statusNames;
  const known = boxes.get(list);
  if (known?.fonts === fonts && known.names === names) return known.box;
  const box = sceneBox(list, { ...renderCtx(s), hide: null });
  boxes.set(list, { fonts, names, box });
  return box;
}

/** The widths of Editor.tsx: below the first a phone, below the second the tools lie at the bottom under another row of buttons. */
const PHONE = 720;
const WIDE = 1270;
/** Height of a floating bar with the paper around it. */
const BAR = 74;
const TWO_ROWS = 126;

/** The edges of the screen where something would hide behind the floating bars, or stand too close to the side. */
function insetsOf({ viewport: { w, h }, mode, zen }: EditorState, more = 0): Insets {
  const side = Math.min(72, w * 0.07) + more;
  // A small window inside another page cannot spare a whole bar twice.
  const bar = zen ? side : Math.min(BAR, h * 0.2) + more;
  const tools = w < WIDE && mode === 'edit' && !zen;
  return { top: bar, right: side, bottom: tools ? TWO_ROWS + more : bar, left: side };
}

const MOST = 1.5;

export function fitAll(editor: Editor, maxZoom = MOST) {
  const s = editor.getState();
  const box = contentBox(editor);
  if (box) s.setCamera(cameraFor(box, s.viewport, { inset: insetsOf(s), maxZoom }));
}

/** Fills the width and starts at the top, for reading a long board like a page. */
export function fitWidth(editor: Editor, maxZoom = MOST) {
  const s = editor.getState();
  const box = contentBox(editor);
  if (!box) return;
  const inset = insetsOf(s);
  const to = cameraFor({ ...box, h: 0 }, s.viewport, { inset, maxZoom });
  s.setCamera({ ...to, y: box.y - inset.top / to.z });
}

export function fitSelection(editor: Editor) {
  const s = editor.getState();
  const box = sceneBox(selected(s), { ...renderCtx(s), hide: null });
  if (box) s.setCamera(cameraFor(box, s.viewport, { inset: insetsOf(s, 24), maxZoom: 2 }));
}

/** From further away than this the texts of a board cannot be read any more. */
const FAR = 0.44;
/** Filling the width has to make them this much bigger to be worth hiding the rest of the board. */
const WORTH = 1.4;
/** What a phone starts with when even its whole width is too little: close enough to read and to touch. */
const CLOSE = 0.5;

/**
 * The first look at a board: all of it, as long as it can be read. Otherwise it
 * opens like a page, as wide as the screen, or on a phone at the corner where
 * reading starts.
 */
export function firstLook(editor: Editor, maxZoom = MOST) {
  fitAll(editor, maxZoom);
  const s = editor.getState();
  const box = contentBox(editor);
  const { camera: whole, viewport } = s;
  if (!box || whole.z >= FAR) return;
  fitWidth(editor, maxZoom);
  const { z } = editor.getState().camera;
  if (viewport.w >= PHONE) {
    if (z < whole.z * WORTH) s.setCamera(whole);
  } else if (z < FAR) {
    const { top, left, right } = insetsOf(s);
    const x = s.viewLang === 'ar' ? box.x + box.w - (viewport.w - right) / CLOSE : box.x - left / CLOSE;
    s.setCamera({ x, y: box.y - top / CLOSE, z: CLOSE });
  }
}

/** Below this zoom an element cannot be read, so going to it also comes closer. */
const READABLE = 0.6;

/** Selects an element and brings it to the middle of the screen. */
export function goTo(editor: Editor, id: string) {
  const s = editor.getState();
  const el = getEl(s, id);
  if (!el) return;
  s.select([id]);
  const to = cameraFor(elBox(el, resolver(s)), s.viewport, { inset: insetsOf(s), maxZoom: Math.max(s.camera.z, READABLE) });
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
