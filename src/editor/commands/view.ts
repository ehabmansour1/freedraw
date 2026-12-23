import type { Bi, Paper } from '@/engine/types';
import { setTheme, type ThemeChoice } from '@/lib/theme';
import { contentBox, fitAll, fitSelection, fitWidth } from '../actions';
import type { Editor } from '../store';
import { some } from './edit';
import type { Command, Shortcut } from './types';

/** What is seen of the board, and how. Nothing here changes the drawing except the paper. */

const viewCommand = (id: string, title: Bi, keywords: string, shortcuts: Shortcut[], run: Command['run']): Command => ({
  id, group: 'view', title, keywords, shortcuts, run, viewer: true,
});

/** Height of the bars at the top, which the first line of a board must not hide behind. */
const BARS = 74;

/** Fills the width and shows the top of the board, below the bars. */
export function readFromTop(editor: Editor) {
  fitWidth(editor);
  const s = editor.getState();
  const box = contentBox(editor);
  if (!box) return;
  const top = (box.y - s.camera.y) * s.camera.z;
  if (top < BARS) s.setCamera({ ...s.camera, y: s.camera.y - (BARS - top) / s.camera.z });
}

export const ZOOM_STEP = 1.2;

/** Zooms around the middle of the screen. */
export function zoomTo(editor: Editor, zoom: number) {
  const { viewport: v, camera, zoomAt } = editor.getState();
  zoomAt(zoom / camera.z, { x: v.w / 2, y: v.h / 2 });
}
const zoomBy = (factor: number) => (editor: Editor) => zoomTo(editor, editor.getState().camera.z * factor);

export const THEMES: { value: ThemeChoice; name: Bi }[] = [
  { value: 'system', name: { ar: 'تلقائي', en: 'Automatic' } },
  { value: 'light', name: { ar: 'فاتح', en: 'Light' } },
  { value: 'dark', name: { ar: 'داكن', en: 'Dark' } },
  { value: 'chalk', name: { ar: 'سبورة', en: 'Chalkboard' } },
];

export const PAPERS: { value: Paper; name: Bi }[] = [
  { value: 'dots', name: { ar: 'نقاط', en: 'Dots' } },
  { value: 'grid', name: { ar: 'مربعات', en: 'Squares' } },
  { value: 'lines', name: { ar: 'أسطر', en: 'Lines' } },
  { value: 'script', name: { ar: 'كراسة خط', en: 'Handwriting' } },
  { value: 'plain', name: { ar: 'سادة', en: 'Plain' } },
];

export const VIEW_COMMANDS: Command[] = [
  viewCommand('fit-all', { ar: 'عرض اللوحة كلها', en: 'Fit all' }, 'ملاءمة كامل zoom whole', [{ code: 'Digit1' }], (editor) => fitAll(editor)),
  viewCommand('fit-width', { ar: 'ملء العرض', en: 'Fit width' }, 'ملاءمة zoom', [{ code: 'Digit2' }], readFromTop),
  {
    ...viewCommand('fit-selection', { ar: 'تكبير المحدد', en: 'Zoom to selection' }, 'ملاءمة focus', [{ code: 'Digit3' }], (editor) => fitSelection(editor)),
    enabled: some,
  },
  viewCommand('zoom-in', { ar: 'تكبير', en: 'Zoom in' }, 'أكبر bigger', [{ code: 'Equal' }], zoomBy(ZOOM_STEP)),
  viewCommand('zoom-out', { ar: 'تصغير', en: 'Zoom out' }, 'أصغر smaller', [{ code: 'Minus' }], zoomBy(1 / ZOOM_STEP)),
  viewCommand('zoom-100', { ar: 'الحجم الفعلي', en: 'Actual size' }, '100%', [{ code: 'Digit0' }], (editor) => zoomTo(editor, 1)),
  {
    id: 'snap', group: 'view', title: { ar: 'المحاذاة التلقائية', en: 'Snap while drawing' }, keywords: 'شبكة خطوط إرشاد grid guides align',
    shortcuts: [{ code: 'KeyS', alt: true }],
    checked: (editor) => editor.getState().snap,
    run: (editor) => editor.getState().set({ snap: !editor.getState().snap }),
  },
  {
    ...viewCommand('zen', { ar: 'وضع التركيز', en: 'Focus mode' }, 'إخفاء الأدوات ملء الشاشة hide zen', [{ code: 'KeyZ', alt: true }], (editor) =>
      editor.getState().set({ zen: !editor.getState().zen })),
    checked: (editor) => editor.getState().zen,
  },
  ...THEMES.map(({ value, name }) =>
    viewCommand(`theme-${value}`, { ar: `المظهر: ${name.ar}`, en: `Theme: ${name.en}` }, 'ألوان ليلي وضع سبورة خضراء night mode blackboard', [], () => setTheme(value)),
  ),
  ...PAPERS.map(({ value, name }): Command => ({
    id: `paper-${value}`, group: 'view', title: { ar: `الورقة: ${name.ar}`, en: `Paper: ${name.en}` }, keywords: 'خلفية background',
    checked: (editor) => editor.getState().settings.paper === value,
    run: (editor) => editor.getState().setSettings({ paper: value }),
  })),
];
