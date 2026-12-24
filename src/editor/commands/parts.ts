import { STATUS, STATUS_KEYS } from '@/engine/theme';
import type { Bi, StatusKey, TableEl, TimelineEl } from '@/engine/types';
import { fitted } from '../actions/sizing';
import { renderCtx } from '../paint/context';
import type { Editor } from '../store';
import {
  withColumn, withMilestone, withMilestoneMoved, withMilestoneStatus, withoutColumn, withoutMilestone, withoutRow, withRow,
} from '../tools/text-fields';
import { cellIn, divided, milestoneIn, touch, type Divided } from './touched';
import type { Command } from './types';

/** Rows and columns of a table, and the milestones of a timeline. */

/** What the server accepts in one element. */
const MOST = { rows: 500, cols: 100, milestones: 200 };

/**
 * One undo step. What was being typed before it is a step of its own. `item` is
 * the part to go on with, and `type` opens its text.
 */
function change(editor: Editor, next: Divided, item: string | undefined, type = false) {
  const s = editor.getState();
  s.set({ editing: null });
  s.end();
  s.begin();
  s.put([fitted(next, s.viewLang, renderCtx(s))]);
  if (item) touch(next.id, item);
  if (!type || !item) return s.end();
  // The step stays open until the text is left, so one undo takes back the part together with its name.
  s.set({ editing: { id: next.id, field: next.type === 'table' ? 'cell' : 'title', item } });
}

const typingIn = (editor: Editor, el: Divided) => editor.getState().editing?.id === el.id;

interface TableChange {
  id: string;
  title: Bi;
  keywords?: string;
  can?(el: TableEl): boolean;
  checked?(el: TableEl): boolean;
  /** The table afterwards, and the cell to go on with. */
  run(el: TableEl, at: { row: number; col: number }, editor: Editor): { el: TableEl; row: number; col: number; added?: boolean };
}

const tableOf = (editor: Editor) => {
  const el = divided(editor.getState());
  return el?.type === 'table' ? el : null;
};

const TABLE: TableChange[] = [
  {
    id: 'row-above', title: { ar: 'إضافة صف فوقه', en: 'Add row above' }, keywords: 'إدراج سطر جدول insert table',
    can: (el) => el.rows.length < MOST.rows, run: (el, { row, col }) => ({ el: withRow(el, row), row, col, added: true }),
  },
  {
    id: 'row-below', title: { ar: 'إضافة صف تحته', en: 'Add row below' }, keywords: 'إدراج سطر جدول insert table',
    can: (el) => el.rows.length < MOST.rows, run: (el, { row, col }) => ({ el: withRow(el, row + 1), row: row + 1, col, added: true }),
  },
  {
    id: 'row-delete', title: { ar: 'حذف الصف', en: 'Delete row' }, keywords: 'إزالة سطر جدول remove table',
    can: (el) => el.rows.length > 1, run: (el, { row, col }) => ({ el: withoutRow(el, row), row, col }),
  },
  {
    id: 'column-before', title: { ar: 'إضافة عمود قبله', en: 'Add column before' }, keywords: 'إدراج جدول insert table',
    can: (el) => el.cols.length < MOST.cols, run: (el, { row, col }, editor) => ({ el: withColumn(el, col, editor.getState().viewLang), row, col, added: true }),
  },
  {
    id: 'column-after', title: { ar: 'إضافة عمود بعده', en: 'Add column after' }, keywords: 'إدراج جدول insert table',
    can: (el) => el.cols.length < MOST.cols,
    run: (el, { row, col }, editor) => ({ el: withColumn(el, col + 1, editor.getState().viewLang), row, col: col + 1, added: true }),
  },
  {
    id: 'column-delete', title: { ar: 'حذف العمود', en: 'Delete column' }, keywords: 'إزالة جدول remove table',
    can: (el) => el.cols.length > 1, run: (el, { row, col }, editor) => ({ el: withoutColumn(el, col, editor.getState().viewLang), row, col }),
  },
  {
    id: 'table-header', title: { ar: 'صف العناوين', en: 'Header row' }, keywords: 'رأس الجدول أول صف first bold table',
    checked: (el) => el.header, run: (el, at) => ({ el: { ...el, header: !el.header }, ...at }),
  },
];

const tableCommand = ({ id, title, keywords, can, checked, run }: TableChange): Command => ({
  id, group: 'edit', title, keywords,
  enabled(editor) {
    const el = tableOf(editor);
    return !!el && (can?.(el) ?? true);
  },
  checked: checked && ((editor) => {
    const el = tableOf(editor);
    return !!el && checked(el);
  }),
  run(editor) {
    const el = tableOf(editor)!;
    const next = run(el, cellIn(el), editor);
    // Somebody who is typing goes on typing in the new row or column.
    change(editor, next.el, `${next.row},${next.col}`, next.added && typingIn(editor, el));
  },
});

const timelineOf = (editor: Editor) => {
  const el = divided(editor.getState());
  return el?.type === 'timeline' ? el : null;
};

/** Without a milestone only adding one makes sense. */
const milestone = (editor: Editor) => {
  const el = timelineOf(editor);
  const at = el ? milestoneIn(el) : -1;
  return el && at >= 0 ? { el, at, id: el.items[at].id } : null;
};

/** A milestone without a name is only a dot, so its name is asked for at once. */
function add(editor: Editor, el: TimelineEl, after: string | null) {
  const next = withMilestone(el, after);
  change(editor, next.el, next.id, true);
}

const roomFor = (editor: Editor) => (timelineOf(editor)?.items.length ?? MOST.milestones) < MOST.milestones;

const moved = (id: string, title: Bi, by: 1 | -1): Command => ({
  id, group: 'edit', title, keywords: 'نقل ترتيب خط زمني move order timeline',
  enabled(editor) {
    const m = milestone(editor);
    return !!m && m.at + by >= 0 && m.at + by < m.el.items.length;
  },
  run(editor) {
    const { el, id: item } = milestone(editor)!;
    change(editor, withMilestoneMoved(el, item, by), item);
  },
});

const coloured = (status: StatusKey): Command => ({
  id: `milestone-${status}`, group: 'edit', quiet: true,
  title: { ar: `حالة المحطة: ${STATUS[status].name.ar}`, en: `Milestone status: ${STATUS[status].name.en}` },
  enabled: (editor) => !!milestone(editor),
  checked(editor) {
    const m = milestone(editor);
    return m?.el.items[m.at].status === status;
  },
  run(editor) {
    const { el, id } = milestone(editor)!;
    change(editor, withMilestoneStatus(el, id, status), id);
  },
});

export const PART_COMMANDS: Command[] = [
  ...TABLE.map(tableCommand),
  {
    id: 'milestone-before', group: 'edit', title: { ar: 'إضافة محطة قبلها', en: 'Add milestone before' }, keywords: 'خط زمني إدراج timeline insert',
    enabled: roomFor,
    run(editor) {
      const el = timelineOf(editor)!;
      add(editor, el, el.items[milestoneIn(el) - 1]?.id ?? null);
    },
  },
  {
    id: 'milestone-after', group: 'edit', title: { ar: 'إضافة محطة بعدها', en: 'Add milestone after' }, keywords: 'خط زمني إدراج timeline insert',
    enabled: roomFor,
    run(editor) {
      const el = timelineOf(editor)!;
      add(editor, el, el.items[milestoneIn(el)]?.id ?? null);
    },
  },
  moved('milestone-earlier', { ar: 'تقديم المحطة', en: 'Move milestone earlier' }, -1),
  moved('milestone-later', { ar: 'تأخير المحطة', en: 'Move milestone later' }, 1),
  {
    id: 'milestone-delete', group: 'edit', title: { ar: 'حذف المحطة', en: 'Delete milestone' }, keywords: 'إزالة خط زمني remove timeline',
    enabled: (editor) => (timelineOf(editor)?.items.length ?? 0) > 1,
    run(editor) {
      const { el, at, id } = milestone(editor)!;
      const next = withoutMilestone(el, id);
      change(editor, next, next.items[Math.min(at, next.items.length - 1)].id);
    },
  },
  ...STATUS_KEYS.map(coloured),
];
