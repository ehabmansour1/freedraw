import { center } from '@/engine/geometry';
import type { Box, El, ElType, TextEl } from '@/engine/types';
import {
  copy, cut, duplicate, goTo, makeEl, nudge, paste, quickConnect, selectAll,
} from '../actions';
import { fitted } from '../actions/sizing';
import { selected, type Editor, type EditingTarget, type TextField } from '../store';
import { useShell } from '../ui/shell/state';
import { touchedText } from './touched';
import type { Command, Shortcut } from './types';
import { neighbour, type Heading } from './walk';

/** Changing what is on the board. */

export const some = (editor: Editor) => editor.getState().selection.length > 0;
/** Locked elements stay where they are, so these need one that is free. */
const someFree = (editor: Editor) => selected(editor.getState()).some((el) => !el.locked);
export const single = (editor: Editor): El | null => {
  const list = selected(editor.getState());
  return list.length === 1 ? list[0] : null;
};

/** The text that Enter opens. */
const MAIN_TEXT: Partial<Record<ElType, TextField>> = {
  shape: 'title', note: 'title', text: 'text', line: 'label', frame: 'title', timeline: 'title', table: 'cell',
};

export function mainText(el: El): EditingTarget | null {
  const field = MAIN_TEXT[el.type];
  return field ? { id: el.id, field, item: field === 'cell' ? '0,0' : undefined } : null;
}

const canType = (el: El | null) => !!el && !el.locked && !!mainText(el);

const texts = (editor: Editor) => selected(editor.getState()).filter((el): el is TextEl => el.type === 'text' && !el.locked);
const allUnderlined = (editor: Editor) => {
  const list = texts(editor);
  return list.length > 0 && list.every((el) => el.underline);
};

/** What Enter places in the middle of the screen when a drawing tool is active, for people without a pointer. */
const DEFAULT_SIZE: Partial<Record<string, [w: number, h: number]>> = {
  shape: [200, 100], note: [220, 130], text: [160, 40], frame: [640, 400],
};

function placeInMiddle(editor: Editor) {
  const s = editor.getState();
  const size = DEFAULT_SIZE[s.tool];
  if (!size) return;
  const { x, y } = center({ x: s.camera.x, y: s.camera.y, w: s.viewport.w / s.camera.z, h: s.viewport.h / s.camera.z });
  const box: Box = { x: x - size[0] / 2, y: y - size[1] / 2, w: size[0], h: size[1] };
  const el = makeEl(editor, s.tool as 'shape' | 'note' | 'text' | 'frame', box);
  s.put([el]);
  s.setTool('select', { lock: s.toolLocked });
  s.select([el.id]);
  s.set({ editing: mainText(el) });
}

/** One step back out: the tool, then the selection, then focus mode. */
function stepOut(editor: Editor) {
  const s = editor.getState();
  if (s.tool !== 'select') s.setTool('select', { lock: s.toolLocked });
  else if (s.selection.length) s.select([]);
  else if (s.zen) s.set({ zen: false });
}

const HEADINGS: Heading[] = ['left', 'right', 'up', 'down'];
const arrowKey = (h: Heading, held: Partial<Shortcut> = {}): Shortcut => ({ code: `Arrow${h[0].toUpperCase()}${h.slice(1)}`, ...held });
const STEP: Record<Heading, [number, number]> = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };

/** Screen pixels the board moves when nothing is selected. */
const PAN = 80;

/** One command per arrow key, because a command does not know which key called it. */
const byArrow = (id: string, title: Command['title'], held: Partial<Shortcut>, run: (editor: Editor, h: Heading) => void, more: Partial<Command> = {}) =>
  HEADINGS.map((h): Command => ({ id: `${id}-${h}`, group: 'edit', title, quiet: true, shortcuts: [arrowKey(h, held)], run: (editor) => run(editor, h), ...more }));

const move = (editor: Editor, h: Heading, by: number) => {
  const [dx, dy] = STEP[h];
  const s = editor.getState();
  if (s.mode === 'edit' && s.selection.length) return nudge(editor, dx * by, dy * by);
  const pan = (PAN * Math.sqrt(by)) / s.camera.z;
  s.setCamera({ ...s.camera, x: s.camera.x + dx * pan, y: s.camera.y + dy * pan });
};

export const EDIT_COMMANDS: Command[] = [
  {
    id: 'undo', group: 'edit', title: { ar: 'تراجع', en: 'Undo' }, keywords: 'رجوع back',
    shortcuts: [{ code: 'KeyZ', mod: true }],
    enabled: (editor) => editor.getState().canUndo,
    run: (editor) => editor.getState().undo(),
  },
  {
    id: 'redo', group: 'edit', title: { ar: 'إعادة', en: 'Redo' },
    shortcuts: [{ code: 'KeyZ', mod: true, shift: true }, { code: 'KeyY', mod: true }],
    enabled: (editor) => editor.getState().canRedo,
    run: (editor) => editor.getState().redo(),
  },
  { id: 'cut', group: 'edit', title: { ar: 'قص', en: 'Cut' }, shortcuts: [{ code: 'KeyX', mod: true }], enabled: someFree, run: (editor) => cut(editor) },
  {
    id: 'copy', group: 'edit', title: { ar: 'نسخ', en: 'Copy' }, viewer: true,
    shortcuts: [{ code: 'KeyC', mod: true }], enabled: some, run: (editor) => copy(editor),
  },
  { id: 'paste', group: 'edit', title: { ar: 'لصق', en: 'Paste' }, shortcuts: [{ code: 'KeyV', mod: true }], run: (editor) => paste(editor) },
  {
    id: 'duplicate', group: 'edit', title: { ar: 'تكرار', en: 'Duplicate' }, keywords: 'نسخة copy',
    shortcuts: [{ code: 'KeyD', mod: true }], enabled: some, run: (editor) => duplicate(editor),
  },
  {
    id: 'delete', group: 'edit', title: { ar: 'حذف', en: 'Delete' }, keywords: 'مسح إزالة remove',
    shortcuts: [{ code: 'Delete' }, { code: 'Backspace' }],
    enabled: someFree,
    run(editor) {
      const s = editor.getState();
      s.remove(selected(s).filter((el) => !el.locked).map((el) => el.id));
    },
  },
  {
    id: 'select-all', group: 'edit', title: { ar: 'تحديد الكل', en: 'Select all' },
    shortcuts: [{ code: 'KeyA', mod: true }],
    run(editor) {
      if (editor.getState().tool !== 'select') editor.getState().setTool('select');
      selectAll(editor);
    },
  },
  {
    id: 'edit-text', group: 'edit', title: { ar: 'تعديل النص', en: 'Edit text' }, keywords: 'كتابة عنوان type title',
    shortcuts: [{ code: 'Enter' }, { code: 'F2' }],
    enabled: (editor) => canType(single(editor)) || !!DEFAULT_SIZE[editor.getState().tool],
    run(editor) {
      const el = single(editor);
      if (el) editor.getState().set({ editing: touchedText(el) ?? mainText(el) });
      else placeInMiddle(editor);
    },
  },
  {
    id: 'underline', group: 'edit', title: { ar: 'خط تحت النص', en: 'Underline' }, keywords: 'تسطير عنوان heading',
    shortcuts: [{ code: 'KeyU', mod: true }], enabled: (editor) => texts(editor).length > 0, checked: allUnderlined,
    run(editor) {
      const underline = !allUnderlined(editor);
      const s = editor.getState();
      // The line needs room under the letters, which also get heavier.
      s.put(texts(editor).filter((el) => el.underline !== underline).map((el) => fitted({ ...el, underline }, s.viewLang)));
    },
  },
  {
    id: 'link', group: 'edit', title: { ar: 'رابط…', en: 'Link…' }, keywords: 'عنوان موقع url web',
    enabled: some, run: () => useShell.setState({ dialog: 'link' }),
  },
  {
    id: 'badge', group: 'edit', title: { ar: 'شارة الحالة…', en: 'Status badge…' }, keywords: 'وسم ملصق tag label',
    enabled: (editor) => single(editor)?.type === 'shape', run: () => useShell.setState({ dialog: 'badge' }),
  },
  {
    id: 'escape', group: 'edit', title: { ar: 'إلغاء', en: 'Cancel' }, quiet: true, viewer: true,
    shortcuts: [{ code: 'Escape' }], run: stepOut,
  },
  ...byArrow('nudge', { ar: 'تحريك المحدد قليلًا', en: 'Nudge the selection' }, {}, (editor, h) => move(editor, h, 1), { viewer: true }),
  ...byArrow('nudge-far', { ar: 'تحريك المحدد أكثر', en: 'Nudge further' }, { shift: true }, (editor, h) => move(editor, h, 10), { viewer: true }),
  ...byArrow('connect', { ar: 'إضافة عنصر متصل', en: 'Add a connected element' }, { mod: true }, (editor, h) => quickConnect(editor, h), {
    enabled: (editor) => !!single(editor),
  }),
  ...byArrow('walk', { ar: 'الانتقال إلى العنصر المتصل', en: 'Walk along the arrows' }, { alt: true }, (editor, h) => {
    const next = neighbour(editor.getState(), h);
    if (next) goTo(editor, next.id);
  }, { viewer: true }),
];
