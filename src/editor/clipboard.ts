import type { Pt } from '@/engine/types';
import { topModal } from '@/components/modals';
import { toast } from '@/components/toast';
import { ImportError } from '@/export/problem';
import { fitted } from './actions/sizing';
import { makeEl } from './actions/make';
import { insertScene, STEP } from './actions/insert';
import { rehomed } from './actions/units';
import { offer, type PasteKind } from './clipboard/choice';
import { isSvg, readPicture } from './clipboard/images';
import { jsonInHtml, payloadOf, TYPE, WEB_TYPE, type Payload } from './clipboard/payload';
import { listItems, looksLikeList, notesFrom, textFrom } from './clipboard/words';
import { tableFields, tableFromHtml, tableFromText } from './clipboard/table';
import { dropPoint } from './pointer/position';
import { els, getEl, type Editor } from './store';

/** Copy, cut, paste and drop. */

export { usePasteChoice, type PasteChoice, type PasteKind } from './clipboard/choice';

const MAX_IMAGES = 200;

/** Messages of actions that run outside React, in the language of the page. */
const say = (ar: string, en: string) => (document.documentElement.lang === 'en' ? en : ar);

/* -------------------------------------------------------------------- copy */

async function write(p: Payload) {
  const blob = (type: string, body: string) => ({ [type]: new Blob([body], { type }) });
  const own = 'supports' in ClipboardItem && ClipboardItem.supports(WEB_TYPE);
  await navigator.clipboard.write([
    new ClipboardItem({ ...blob('text/plain', p.text), ...blob('text/html', p.html), ...(own && blob(WEB_TYPE, p.json)) }),
  ]);
}

/** Puts the selection on the clipboard. For buttons and menus; Ctrl+C arrives as an event, see listenClipboard(). */
export async function copy(editor: Editor): Promise<void> {
  const payload = payloadOf(editor.getState());
  if (!payload) return;
  try {
    await write(payload);
  } catch {
    // Pages without the asynchronous clipboard still get the copy event, which our own listener answers.
    if (!document.execCommand('copy')) toast(say('لم يسمح المتصفح بالنسخ', 'The browser did not allow copying'), { tone: 'error' });
  }
}

const removeSelection = (editor: Editor) => {
  const s = editor.getState();
  s.remove(s.selection.filter((id) => !getEl(s, id)?.locked));
};

export async function cut(editor: Editor): Promise<void> {
  await copy(editor);
  removeSelection(editor);
}

/* ------------------------------------------------------------------- paste */

interface Incoming {
  json: string | null;
  html: string;
  text: string;
  files: File[];
}

const fromTransfer = (data: DataTransfer): Incoming => {
  const html = data.getData('text/html');
  return { json: data.getData(TYPE) || jsonInHtml(html), html, text: data.getData('text/plain'), files: Array.from(data.files) };
};

const pasted = new WeakMap<Editor, { at: Pt; times: number }>();

/**
 * Where the next paste goes. Several in a row without moving the pointer would
 * lie exactly on top of each other and look like one, so each is a step further
 * on, like copies made with Ctrl+D.
 */
export function pastePoint(editor: Editor): Pt {
  const at = dropPoint(editor);
  const last = pasted.get(editor);
  const times = last && last.at.x === at.x && last.at.y === at.y ? last.times + 1 : 0;
  pasted.set(editor, { at, times });
  const by = STEP * times;
  return { x: at.x + (editor.getState().viewLang === 'ar' ? -by : by), y: at.y + by };
}

/** Boards from files and from the clipboard are checked by the same importer. */
async function insertFile(editor: Editor, file: File, at: Pt) {
  const { importAny } = await import('@/export');
  insertScene(editor, await importAny(file), at);
}

const isPicture = (file: Blob) => file.type.startsWith('image/');

/** A picture made by freedraw may carry its board, which is worth more than its pixels. */
async function placeFiles(editor: Editor, files: File[], at: Pt) {
  const { z } = editor.getState().camera;
  let place = at;
  for (const file of files) {
    if (isPicture(file)) await addImage(editor, file, place);
    else {
      try {
        await insertFile(editor, file, place);
      } catch (error) {
        const reason = error instanceof ImportError ? error.detail : undefined;
        toast(reason ? say(reason.ar, reason.en) : say(`لا يمكن فتح الملف «${file.name}» على اللوحة`, `“${file.name}” cannot be opened on the board`), { tone: 'error' });
      }
    }
    place = { x: place.x + 32 / z, y: place.y + 32 / z };
  }
}

async function receive(editor: Editor, data: Incoming, at: Pt) {
  if (data.json) return insertFile(editor, new File([data.json], 'clipboard.freedraw', { type: 'application/json' }), at);
  // Spreadsheets also send a picture of the cells, so the cells come first.
  const rows = tableFromHtml(data.html) ?? tableFromText(data.text);
  if (rows && !(rows.length === 1 && rows[0].length === 1)) return offerWords(editor, rows, at);
  if (data.files.length) return placeFiles(editor, data.files, at);
  if (data.text.trim()) await pasteText(editor, data.text, at);
}

/** Pastes from a button or menu. Browsers ask for permission here, which Ctrl+V does not need. */
export async function paste(editor: Editor): Promise<void> {
  const at = pastePoint(editor);
  try {
    const data: Incoming = { json: null, html: '', text: '', files: [] };
    for (const item of await navigator.clipboard.read()) {
      const read = async (type: string) => (item.types.includes(type) ? (await item.getType(type)).text() : '');
      data.json ||= (await read(WEB_TYPE)) || null;
      data.html ||= await read('text/html');
      data.text ||= await read('text/plain');
      const picture = item.types.find((t) => t.startsWith('image/'));
      if (picture) data.files.push(new File([await item.getType(picture)], 'image', { type: picture }));
    }
    data.json ??= jsonInHtml(data.html);
    await receive(editor, data, at);
  } catch {
    toast(say('لم يسمح المتصفح بقراءة الحافظة. الصق من لوحة المفاتيح: Ctrl+V', 'The browser did not allow reading the clipboard. Paste with the keyboard: Ctrl+V'), { tone: 'error' });
  }
}

const SVG = /^\s*(?:<\?xml[^>]*>\s*|<!--[^]*?-->\s*|<!DOCTYPE[^>]*>\s*)*<svg[\s>]/i;
const BOARD = /^\s*\{[^]*"(?:format|type)"\s*:\s*"(?:freedraw|excalidraw)/;

/** Pastes words: a picture when they are SVG source, a table, a list of notes, or text. */
export async function pasteText(editor: Editor, text: string, at: Pt = dropPoint(editor)): Promise<void> {
  if (SVG.test(text)) return addImage(editor, new Blob([text], { type: 'image/svg+xml' }), at);
  if (BOARD.test(text)) return insertFile(editor, new File([text], 'clipboard.freedraw', { type: 'application/json' }), at);
  const rows = tableFromText(text);
  if (rows) return offerWords(editor, rows, at);
  const lines = listItems(text);
  if (lines.length > 1) offerWords(editor, lines.map((l) => [l]), at, text);
  else put(editor, [textFrom(editor, text, at)]);
}

function put(editor: Editor, list: Parameters<typeof rehomed>[1]) {
  const s = editor.getState();
  s.put(rehomed(s, list));
  s.set({ tool: 'select', selection: list.map((el) => el.id) });
}

/** Places rows of words in the way that suits them best and offers the other ways. */
function offerWords(editor: Editor, rows: string[][], at: Pt, source = rows.map((r) => r.join('\t')).join('\n')) {
  const guess: PasteKind = rows[0].length > 1 ? 'table' : looksLikeList(rows.map((r) => r[0])) ? 'notes' : 'text';
  offer(editor, ['table', 'notes', 'text'], guess, (kind) => {
    if (kind === 'text') return put(editor, [textFrom(editor, source, at)]);
    if (kind === 'notes') return put(editor, notesFrom(editor, rows, at));
    const s = editor.getState();
    const fields = tableFields(rows, s.viewLang, s.brush.font);
    const table = fitted(makeEl(editor, 'table', { x: at.x - fields.w / 2, y: at.y, w: fields.w, h: fields.h }, fields), s.viewLang);
    put(editor, [{ ...table, y: at.y - Math.min(table.h, s.viewport.h / s.camera.z) / 2 }]);
  });
}

/** Puts a picture on the board, around a point or in the middle of the screen. */
export async function addImage(editor: Editor, blob: Blob, at: Pt = dropPoint(editor)): Promise<void> {
  const s = editor.getState();
  if (els(s).filter((el) => el.type === 'image').length >= MAX_IMAGES) {
    toast(say('وصلت اللوحة إلى الحد الأقصى: 200 صورة', 'This board has reached its limit of 200 pictures'), { tone: 'error' });
    return;
  }
  try {
    const { file, w, h } = await readPicture(blob);
    const now = editor.getState();
    const room = { w: (now.viewport.w * 0.6) / now.camera.z, h: (now.viewport.h * 0.6) / now.camera.z };
    // A vector picture has no size in pixels, so a small one may fill more of the screen.
    const k = Math.min(isSvg(blob) ? Math.max(1, 200 / Math.max(w, h)) : 1, room.w / w, room.h / h);
    if (!now.files[file.id]) now.addFile(file);
    put(editor, [makeEl(editor, 'image', { x: at.x - (w * k) / 2, y: at.y - (h * k) / 2, w: w * k, h: h * k }, { fileId: file.id, opacity: 100 })]);
  } catch {
    toast(say('تعذّرت قراءة هذه الصورة', 'This picture could not be read'), { tone: 'error' });
  }
}

/* ------------------------------------------------------------------ events */

const TYPING = 'input, textarea, select, [contenteditable]:not([contenteditable=false])';

/** Somebody is typing, is in a dialog, or has marked words of the page to copy. */
const busy = (e: Event) =>
  e.defaultPrevented || !!topModal() || (e.target instanceof Element && !!e.target.closest(TYPING)) || !!window.getSelection()?.toString();

const canEdit = (editor: Editor) => editor.getState().mode === 'edit';

/** Answers Ctrl+C, Ctrl+X and Ctrl+V. The events carry the content, so no permission is needed. */
export function listenClipboard(editor: Editor): () => void {
  const onCopy = (e: ClipboardEvent) => {
    if (busy(e) || !e.clipboardData) return;
    const payload = payloadOf(editor.getState());
    if (!payload) return;
    e.preventDefault();
    e.clipboardData.setData('text/plain', payload.text);
    e.clipboardData.setData('text/html', payload.html);
    e.clipboardData.setData(TYPE, payload.json);
    if (e.type === 'cut' && canEdit(editor)) removeSelection(editor);
  };
  const onPaste = (e: ClipboardEvent) => {
    if (busy(e) || !e.clipboardData || !canEdit(editor)) return;
    e.preventDefault();
    void receiveSafely(editor, fromTransfer(e.clipboardData), pastePoint(editor));
  };
  window.addEventListener('copy', onCopy);
  window.addEventListener('cut', onCopy);
  window.addEventListener('paste', onPaste);
  return () => {
    window.removeEventListener('copy', onCopy);
    window.removeEventListener('cut', onCopy);
    window.removeEventListener('paste', onPaste);
  };
}

async function receiveSafely(editor: Editor, data: Incoming, at: Pt) {
  try {
    await receive(editor, data, at);
  } catch {
    toast(say('تعذّر لصق هذا المحتوى', 'This could not be pasted'), { tone: 'error' });
  }
}

/** Something was dropped on the canvas: files, or words dragged from another page. */
export const receiveDrop = (editor: Editor, data: DataTransfer, at: Pt) => receiveSafely(editor, fromTransfer(data), at);
