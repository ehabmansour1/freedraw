import { measureEl, type RenderCtx } from '@/engine/render';
import { bi, STATUS } from '@/engine/theme';
import type { Bi, DocSettings, El, Lang, Milestone, StatusKey } from '@/engine/types';
import { newId } from '@/editor/store';
import { frame, grown, legend, note, shape, stacked, table, text, timeline } from '../shared/make';

/**
 * Ready-made arrangements, laid out in the reading direction of `lang` around
 * the origin. They are plain elements: nothing remembers that it was a kanban.
 */

const COL = 160;
const ROW = 46;

export function makeTable(rows: number, cols: number): El[] {
  const w = cols * COL;
  const h = rows * ROW;
  return [
    table({ x: -w / 2, y: -h / 2, w, h }, {
      cells: Array.from({ length: rows }, () => Array.from({ length: cols }, () => bi())),
      cols: Array<number>(cols).fill(COL),
      rows: Array<number>(rows).fill(ROW),
    }),
  ];
}

/** Explains what the board uses; `ctx` is the board it will stand on. */
export function makeLegend(ctx: RenderCtx): El[] {
  const el = legend({ x: -230, y: 0, w: 460, h: 80 });
  return [{ ...el, h: Math.max(measureEl(el, 'ar', ctx).h, measureEl(el, 'en', ctx).h) }];
}

const STEPS: [StatusKey, string, string, string, string][] = [
  ['done', 'البداية', 'Kick-off', 'الأسبوع 1', 'Week 1'],
  ['done', 'التخطيط', 'Planning', 'الأسبوع 2', 'Week 2'],
  ['progress', 'التنفيذ', 'Build', 'الأسبوع 4', 'Week 4'],
  ['ready', 'المراجعة', 'Review', 'الأسبوع 7', 'Week 7'],
  ['plain', 'الإطلاق', 'Launch', 'الأسبوع 8', 'Week 8'],
];

export function makeTimeline(): El[] {
  const items: Milestone[] = STEPS.map(([status, ar, en, arWhen, enWhen]) => ({ id: newId(), title: bi(ar, en), body: bi(arWhen, enWhen), status }));
  return [grown(timeline({ x: -410, y: -90, w: 820, h: 180 }, { title: bi('الخطة الزمنية', 'Timeline'), items }))];
}

/** Turns positions counted from the reading side into x. */
const fromStart = (lang: Lang, total: number) => (at: number, w: number) => (lang === 'ar' ? total - at - w : at) - total / 2;

const COLUMNS: [StatusKey, Bi[]][] = [
  ['ready', [bi('مهمة جديدة', 'New task'), bi('مهمة ثانية', 'Second task')]],
  ['progress', [bi('مهمة نعمل عليها', 'Task in hand')]],
  ['blocked', [bi('مهمة تنتظر ردًّا', 'Task on hold')]],
  ['done', [bi('مهمة اكتملت', 'Finished task')]],
];

export function makeKanban(lang: Lang, names: DocSettings['statusNames']): El[] {
  const [colW, gap, pad, head] = [230, 18, 28, 62];
  const w = pad * 2 + COLUMNS.length * colW + (COLUMNS.length - 1) * gap;
  const h = 520;
  const x = fromStart(lang, w);
  const top = -h / 2;
  const board = frame({ x: -w / 2, y: top, w, h }, bi('لوحة المهام', 'Task board'));
  const parts = COLUMNS.flatMap(([status, cards], i): El[] => {
    const at = pad + i * (colW + gap);
    return [
      shape({ x: x(at, colW), y: top + head, w: colW, h: h - head - pad }, { kind: 'round', stroke: '#868e96', strokeWidth: 1.2 }),
      shape({ x: x(at + 14, colW - 28), y: top + head + 14, w: colW - 28, h: 44 }, { status, title: names[status] ?? STATUS[status].name, fontSize: 21 }),
      ...cards.map((title, k) =>
        grown(note({ x: x(at + 20, colW - 40), y: top + head + 78 + k * 106, w: colW - 40, h: 88 }, { title, status, align: 'center', fontSize: 19 })),
      ),
    ];
  });
  return stacked([board, ...parts.map((el) => ({ ...el, frame: board.id }))]);
}

const LANES = [bi('مقدّم الطلب', 'Requester'), bi('المراجعة', 'Review'), bi('التنفيذ', 'Delivery')];

export function makeSwimlanes(): El[] {
  const [w, h, gap] = [980, 190, 14];
  const total = LANES.length * h + (LANES.length - 1) * gap;
  return stacked(LANES.map((title, i) => frame({ x: -w / 2, y: i * (h + gap) - total / 2, w, h }, title)));
}

export const makeDate = (words: Bi): El[] => [text({ x: 0, y: 0 }, words, { fontSize: 26 })];
