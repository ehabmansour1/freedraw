import { STATUS } from '@/engine/theme';
import type { Scene, StatusKey } from '@/engine/types';
import { Board, type Words } from '../kit';

type Bar = [from: number, to: number, status: StatusKey, note: Words];
const TASKS: [group: Words, name: Words, bar: Bar][] = [
  [['التحضير', 'Preparation'], ['مقابلات مع القرّاء', 'Interviews with readers'], [0, 2, 'done', ['عشرون مقابلة', 'twenty interviews']]],
  [['التحضير', 'Preparation'], ['اختيار المجموعة الأولى', 'Choosing the first collection'], [1, 3, 'done', ['ألف كتاب', 'a thousand books']]],
  [['البناء', 'Building'], ['المسح الضوئي', 'Scanning'], [3, 8, 'progress', ['600 كتاب حتى الآن', '600 books so far']]],
  [['البناء', 'Building'], ['موقع القراءة', 'The reading site'], [4, 9, 'progress', ['التصميم انتهى والتطوير جارٍ', 'design finished, development under way']]],
  [['البناء', 'Building'], ['اتفاقيات الناشرين', 'Agreements with publishers'], [5, 7, 'blocked', ['بانتظار توقيعين', 'two signatures missing']]],
  [['الإطلاق', 'Launch'], ['تجربة مع مدرستين', 'Trial with two schools'], [9, 11, 'ready', ['المدرستان جاهزتان', 'both schools are ready']]],
  [['الإطلاق', 'Launch'], ['الافتتاح للجميع', 'Open to everyone'], [11, 12, 'plain', ['', '']]],
];
const MONTHS: Words[] = [['يناير', 'January'], ['فبراير', 'February'], ['مارس', 'March']];

const X = 40;
const NAMES = 330;
const WEEK = 104;
const TOP = 160;
const ROW = 78;
const HEAD = 92;

export function build(): Scene {
  const b = new Board('timeline', ['الجدول الزمني للمشروع', 'Project timeline']);
  b.heading(X, 10, ['الجدول الزمني للمشروع', 'Project timeline'], ['مكتبة رقمية في اثني عشر أسبوعًا: ما انتهى، وما يجري، وما ينتظر', 'A digital library in twelve weeks: what is finished, running and waiting']);
  const left = X + NAMES;
  const width = WEEK * 12;
  const bottom = TOP + HEAD + ROW * TASKS.length;
  const thin = { stroke: '#ced4da', strokeWidth: 1.3, roughness: 0.5 };

  MONTHS.forEach((name, i) => b.shape({ x: left + i * WEEK * 4, y: TOP, w: WEEK * 4, h: 52 }, name, undefined, { fill: '#dee2e6', fillStyle: 'hachure', fontSize: 23, roughness: 0.6 }));
  for (let w = 0; w < 12; w++) b.text(left + (w + 0.5) * WEEK, TOP + 58, [`${w + 1}`, `${w + 1}`], { fontSize: 19, font: 'sans', align: 'center', stroke: '#495057' });
  for (let i = 0; i <= TASKS.length; i++) b.line([X, TOP + HEAD + i * ROW, left + width, TOP + HEAD + i * ROW], thin);
  for (let m = 0; m <= 3; m++) b.line([left + m * WEEK * 4, TOP + HEAD, left + m * WEEK * 4, bottom], thin);

  const bars = TASKS.map(([group, name, [from, to, status, note]], i) => {
    const y = TOP + HEAD + i * ROW;
    b.text(X + 8, y + 10, name, { fontSize: 23 });
    b.text(X + 8, y + 42, group, { fontSize: 16, font: 'sans', stroke: '#868e96' });
    const box = { x: left + from * WEEK + 6, y: y + 14, w: (to - from) * WEEK - 12, h: ROW - 28 };
    if (status === 'plain') return b.shape({ x: left + (from + 0.5) * WEEK - 28, y: y + 8, w: 56, h: 60 }, undefined, undefined, { kind: 'star', fill: '#ffec99', fillStyle: 'solid', stroke: '#f08c00' });
    return b.shape(box, undefined, note, { kind: 'round', status, stroke: STATUS[status].stroke, fontSize: 22, align: 'start' });
  });
  b.link(bars[1], bars[2], 'flow', { routing: 'elbow', from: [1, 0.5], to: [0.09, 0] });
  b.link(bars[3], bars[5], 'flow', { routing: 'elbow', from: [1, 0.5], to: [0.2, 0] });
  b.link(bars[5], bars[6], 'flow', { routing: 'elbow', from: [1, 0.5], to: [0.5, 0] });

  const today = left + WEEK * 7.3;
  b.line([today, TOP + HEAD - 6, today, bottom + 26], { stroke: '#e03131', strokeWidth: 2.4, strokeStyle: 'dashed' });
  b.shape({ x: today - 66, y: bottom + 30, w: 132, h: 50 }, ['نحن هنا', 'We are here'], undefined, { kind: 'round', fill: '#ffc9c9', fillStyle: 'solid', stroke: '#e03131', fontSize: 21 });
  b.legend({ x: X, y: bottom + 36, w: NAMES + WEEK * 4, h: 80 });
  return b.scene();
}
