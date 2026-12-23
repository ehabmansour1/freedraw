import type { El } from '@/engine/types';
import { align, distribute, group, tidy, toggleLock, ungroup, wrapInFrame } from '../actions';
import { selected, type Editor } from '../store';
import { some } from './edit';
import type { Command } from './types';

/** Placing, ordering and grouping what is selected. */

const free = (editor: Editor): El[] => selected(editor.getState()).filter((el) => !el.locked);
const atLeast = (n: number) => (editor: Editor) => free(editor).length >= n;

export type AlignTo = Parameters<typeof align>[1];
export type OrderTo = 'front' | 'forward' | 'backward' | 'back';

/** Start is the side where reading starts: the right in an Arabic board. */
const ALIGN: { to: AlignTo; ar: string; en: string }[] = [
  { to: 'start', ar: 'محاذاة إلى البداية', en: 'Align to the start' },
  { to: 'center', ar: 'توسيط أفقي', en: 'Centre horizontally' },
  { to: 'end', ar: 'محاذاة إلى النهاية', en: 'Align to the end' },
  { to: 'top', ar: 'محاذاة إلى الأعلى', en: 'Align to the top' },
  { to: 'middle', ar: 'توسيط عمودي', en: 'Centre vertically' },
  { to: 'bottom', ar: 'محاذاة إلى الأسفل', en: 'Align to the bottom' },
];

const ORDER: { to: OrderTo; ar: string; en: string; code: string; shift?: boolean }[] = [
  { to: 'front', ar: 'إلى المقدمة', en: 'Bring to front', code: 'BracketRight', shift: true },
  { to: 'forward', ar: 'خطوة إلى الأمام', en: 'Bring forward', code: 'BracketRight' },
  { to: 'backward', ar: 'خطوة إلى الخلف', en: 'Send backward', code: 'BracketLeft' },
  { to: 'back', ar: 'إلى الخلفية', en: 'Send to back', code: 'BracketLeft', shift: true },
];

export const ARRANGE_COMMANDS: Command[] = [
  ...ORDER.map(({ to, ar, en, code, shift }): Command => ({
    id: `order-${to}`, group: 'arrange', title: { ar, en }, keywords: 'طبقة ترتيب layer order',
    shortcuts: [{ code, shift }], enabled: some,
    run: (editor) => editor.getState().reorder(editor.getState().selection, to),
  })),
  ...ALIGN.map(({ to, ar, en }): Command => ({
    id: `align-${to}`, group: 'arrange', title: { ar, en }, keywords: 'صف line up',
    enabled: atLeast(2), run: (editor) => align(editor, to),
  })),
  { id: 'distribute-x', group: 'arrange', title: { ar: 'توزيع أفقي متساوٍ', en: 'Distribute horizontally' }, keywords: 'مسافات spacing', enabled: atLeast(3), run: (editor) => distribute(editor, 'x') },
  { id: 'distribute-y', group: 'arrange', title: { ar: 'توزيع عمودي متساوٍ', en: 'Distribute vertically' }, keywords: 'مسافات spacing', enabled: atLeast(3), run: (editor) => distribute(editor, 'y') },
  { id: 'tidy', group: 'arrange', title: { ar: 'ترتيب في شبكة', en: 'Tidy into a grid' }, keywords: 'تنظيم صفوف rows clean', enabled: atLeast(3), run: (editor) => tidy(editor) },
  { id: 'group', group: 'arrange', title: { ar: 'تجميع', en: 'Group' }, keywords: 'مجموعة', shortcuts: [{ code: 'KeyG', mod: true }], enabled: atLeast(2), run: (editor) => group(editor) },
  {
    id: 'ungroup', group: 'arrange', title: { ar: 'فك التجميع', en: 'Ungroup' }, keywords: 'مجموعة',
    shortcuts: [{ code: 'KeyG', mod: true, shift: true }],
    enabled: (editor) => free(editor).some((el) => el.groups.length > 0), run: (editor) => ungroup(editor),
  },
  { id: 'wrap-frame', group: 'arrange', title: { ar: 'وضع داخل إطار', en: 'Wrap in a frame' }, keywords: 'مسار شريحة lane slide', enabled: some, run: (editor) => wrapInFrame(editor) },
  {
    id: 'lock', group: 'arrange', title: { ar: 'قفل', en: 'Lock' }, keywords: 'تثبيت فتح القفل unlock pin',
    shortcuts: [{ code: 'KeyL', mod: true, shift: true }], enabled: some,
    checked(editor) {
      const list = selected(editor.getState());
      return list.length > 0 && list.every((el) => el.locked);
    },
    run: (editor) => toggleLock(editor),
  },
];
