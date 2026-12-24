import { INK } from '@/engine/theme';
import type { Box, El, Lang, StatusKey } from '@/engine/types';
import { drawing } from '../drawing';
import { inkEl } from './ink';

/**
 * What is drawn on the home page. Positions are counted from the reading side
 * with 0 in the middle of the page, so the drawing changes sides with the
 * language by itself.
 */

/** Beside the headline: from an idea to something that works. */
export function heroSketch(lang: Lang, wide: boolean): El[] {
  return drawing('hero', lang, (b) => {
    if (wide) {
      const idea = b.note({ x: 40, y: 86, w: 158, h: 104 }, ['فكرة', 'An idea'], ['من اجتماع اليوم', 'from the meeting'], { fill: '#ffec99', fontSize: 27, align: 'center' });
      const draw = b.shape({ x: 330, y: 92, w: 190, h: 92 }, ['نرسمها معًا', 'Draw it together'], undefined, { kind: 'round', status: 'ready', fontSize: 25 });
      const ask = b.shape({ x: 322, y: 272, w: 206, h: 128 }, ['واضحة للجميع؟', 'Clear to all?'], undefined, { kind: 'diamond', fontSize: 22 });
      const build = b.shape({ x: 48, y: 290, w: 176, h: 92 }, ['ننفّذها', 'Build it'], undefined, { status: 'done', fontSize: 27, badge: { status: 'done', text: { ar: 'هذا الأسبوع', en: 'This week' }, pos: 'te' } });
      const star = b.shape({ x: 86, y: 468, w: 104, h: 100 }, undefined, undefined, { kind: 'star', fill: '#ffec99', fillStyle: 'hachure', stroke: '#e67700', strokeWidth: 2.2 });
      b.link(idea, draw, 'flow', { from: [1, 0.5], to: [0, 0.5], bend: -14 });
      b.link(draw, ask, 'flow', { from: [0.5, 1], to: [0.5, 0] });
      b.link(ask, build, 'flow', { from: [0, 0.5], to: [1, 0.5], label: ['نعم', 'Yes'], fontSize: 19 });
      b.link(ask, draw, 'return', { from: [1, 0.5], to: [1, 0.5], bend: 74, label: ['نعدّلها', 'Change it'], fontSize: 19 });
      b.link(build, star, 'flow', { from: [0.5, 1], to: [0.5, 0] });
      b.text(216, 492, ['وصلنا', 'There it is'], { fontSize: 32, stroke: '#e67700' });
      return;
    }
    const idea = b.note({ x: -164, y: 26, w: 122, h: 82 }, ['فكرة', 'An idea'], undefined, { fill: '#ffec99', fontSize: 26, align: 'center' });
    const draw = b.shape({ x: 22, y: 30, w: 140, h: 76 }, ['نرسمها معًا', 'Draw it together'], undefined, { kind: 'round', status: 'ready', fontSize: 22 });
    const build = b.shape({ x: -160, y: 190, w: 124, h: 78 }, ['ننفّذها', 'Build it'], undefined, { status: 'done', fontSize: 25 });
    b.link(idea, draw, 'flow', { from: [1, 0.5], to: [0, 0.5], bend: -8 });
    b.link(draw, build, 'flow', { from: [0.5, 1], to: [1, 0.5], bend: 34 });
  });
}

/** Points at the pens until somebody picks one up. */
export function heroHint(lang: Lang): El[] {
  return drawing('hint', lang, (b) => {
    b.text(-560, 566, ['جرّب القلم، الورقة كلها لك', 'Try the pen, the whole sheet is yours'], { fontSize: 23, stroke: '#1971c2' });
    b.line([-316, 608, -258, 646, -190, 654], { routing: 'curve', endHead: 'arrow', stroke: '#1971c2', strokeWidth: 2 });
  });
}

/** The same few steps, drawn to be seen in both directions. */
export function mirrorSketch(lang: Lang, wide: boolean): El[] {
  return drawing('mirror', lang, (b) => {
    const [x2, x3, y3] = wide ? [236, 472, 78] : [204, 204, 214];
    const [w, h] = wide ? [158, 84] : [136, 78];
    b.text(0, 0, ['رحلة الطلب', 'Journey of an order'], { fontSize: wide ? 34 : 30, underline: true });
    const order = b.shape({ x: 0, y: 78, w, h }, ['الطلب', 'Order'], undefined, { status: 'done', fontSize: 25 });
    const pack = b.shape({ x: x2, y: 78, w, h }, ['التجهيز', 'Packing'], undefined, { status: 'progress', fontSize: 25, kind: 'round' });
    const send = b.shape({ x: x3, y: y3, w, h }, ['التسليم', 'Delivery'], undefined, { status: 'ready', fontSize: 25 });
    b.link(order, pack);
    b.link(pack, send, 'flow', wide ? {} : { from: [0.5, 1], to: [0.5, 0] });
    if (wide) b.link(send, order, 'return', { from: [0.5, 1], to: [0.5, 1], bend: -64, label: ['استبدال القطعة', 'Swap the part'], fontSize: 18 });
    else b.link(send, order, 'return', { from: [0, 0.5], to: [0.5, 1], bend: -40, label: ['استبدال', 'Swap'], fontSize: 18 });
  });
}

export const STEPS = ['received', 'priced', 'packed', 'shipped'] as const;
export type Step = (typeof STEPS)[number];

const STEP_NAMES: Record<Step, [ar: string, en: string]> = {
  received: ['استلام الطلب', 'Receive the order'],
  priced: ['اعتماد السعر', 'Approve the price'],
  packed: ['تجهيز البضاعة', 'Pack the goods'],
  shipped: ['الشحن', 'Ship'],
};

/** Two teams, four steps, and what each colour means. */
export function laneSketch(lang: Lang, wide: boolean, status: Record<Step, StatusKey>): { els: El[]; steps: { step: Step; box: Box }[] } {
  const steps: { step: Step; el: El }[] = [];
  const els = drawing('lanes', lang, (b) => {
    const add = (step: Step, x: number, y: number) => {
      const box = wide ? { x, y, w: 186, h: 82 } : { x, y, w: 148, h: 80 };
      const el = b.shape(box, STEP_NAMES[step], undefined, { status: status[step], fontSize: wide ? 24 : 22 });
      steps.push({ step, el });
      return el;
    };
    const lane = wide
      ? [{ x: 0, y: 0, w: 780, h: 158 }, { x: 0, y: 176, w: 780, h: 158 }]
      : [{ x: 0, y: 0, w: 172, h: 296 }, { x: 184, y: 0, w: 172, h: 296 }];
    const at = wide ? [[36, 56], [300, 56], [300, 232], [560, 232]] : [[12, 62], [12, 190], [196, 190], [196, 62]];
    b.lane(lane[0], ['المبيعات', 'Sales'], () => {
      add('received', at[0][0], at[0][1]);
      add('priced', at[1][0], at[1][1]);
    });
    b.lane(lane[1], ['المستودع', 'Warehouse'], () => {
      add('packed', at[2][0], at[2][1]);
      add('shipped', at[3][0], at[3][1]);
    });
    const [received, priced, packed, shipped] = steps.map((s) => s.el);
    const down = { from: [0.5, 1] as [number, number], to: [0.5, 0] as [number, number] };
    b.link(received, priced, 'flow', wide ? {} : down);
    b.link(priced, packed, 'flow', wide ? down : {});
    b.link(packed, shipped, 'flow', wide ? {} : { from: [0.5, 0], to: [0.5, 1] });
    if (wide) b.legend({ x: 0, y: 350, w: 780, h: 40 });
    else b.legend({ x: 0, y: 312, w: 356, h: 90 });
  });
  const seen = new Map(els.map((e) => [e.id, e]));
  // Unnamed arrows, so that the legend is only about the colours.
  return { els: els.map((e) => (e.type === 'line' ? { ...e, kind: 'plain' } : e)), steps: steps.map(({ step, el }) => ({ step, box: seen.get(el.id)! })) };
}

export const stepName = (step: Step, lang: Lang) => STEP_NAMES[step][lang === 'ar' ? 0 : 1];

/** What an AI app draws, after the first, the second and the third sentence. The three steps come first. */
export function assistantSketch(lang: Lang, wide: boolean, said: number): El[] {
  return drawing('assistant', lang, (b) => {
    const [w, h] = wide ? [164, 84] : [178, 78];
    const at = (i: number) => (wide ? { x: i * 236, y: 40, w, h } : { x: 0, y: i * 112, w, h });
    const status = (key: StatusKey) => (said > 2 ? { status: key } : {});
    const ask = b.shape(at(0), ['تقديم الطلب', 'File the request'], undefined, { fontSize: 23, kind: 'round', ...status('done') });
    const agree = b.shape(at(1), ['موافقة المدير', 'Manager agrees'], undefined, { fontSize: 23, ...status('done') });
    const leave = b.shape(at(2), ['تبدأ الإجازة', 'Leave begins'], undefined, { fontSize: 23, kind: 'round', ...status('ready') });
    const down = wide ? {} : { from: [0.5, 1] as [number, number], to: [0.5, 0] as [number, number] };
    b.link(ask, agree, 'flow', down);
    b.link(agree, leave, 'flow', down);
    if (said < 2) return;
    const back = wide ? { from: [0.5, 1] as [number, number], to: [0.5, 1] as [number, number], bend: -58 } : { from: [1, 0.5] as [number, number], to: [1, 0.5] as [number, number], bend: 62 };
    b.link(agree, ask, 'return', { ...back, label: ['رُفض', 'Refused'], fontSize: 18 });
  });
}

type Turn = readonly [x: number, y: number];

/** A circle as a hurried hand draws it. */
const HASTY: Turn[] = [[62, 22], [34, 30], [18, 58], [24, 92], [54, 108], [88, 100], [104, 70], [92, 36], [66, 26], [48, 34]];

/** What the pen does and what becomes of it. */
export function shapeHint(lang: Lang): El[] {
  const clean = drawing('hold', lang, (b) => {
    b.line([134, 72, 188, 72], { endHead: 'arrow', stroke: '#868e96' });
    b.shape({ x: 212, y: 22, w: 96, h: 96 }, undefined, undefined, { kind: 'ellipse', stroke: '#1971c2', strokeWidth: 2.4 });
  });
  const side = lang === 'ar' ? -1 : 1;
  const hasty = inkEl(trace(HASTY.map(([x, y]) => [x * side, y] as const)), { mode: 'pen', color: '#868e96', width: 4 }, 0.1);
  return [{ ...hasty, id: 'hasty', seed: 3 }, ...clean];
}

/** The letters و ر د as the pen moves, right to left. The nib makes them thick and thin. */
const LETTERS: Turn[][] = [
  [[96, 48], [84, 34], [68, 36], [64, 52], [76, 61], [92, 55], [97, 48], [94, 68], [78, 90], [54, 104], [28, 106]],
  [[16, 34], [20, 50], [14, 72], [-6, 92], [-32, 100]],
  [[-62, 4], [-48, 26], [-44, 46], [-56, 56], [-78, 58], [-102, 54]],
];

/** Points along a soft curve through the turns of a letter. */
function trace(turns: Turn[], each = 10): number[] {
  const out: number[] = [];
  const at = (i: number) => turns[Math.min(turns.length - 1, Math.max(0, i))];
  for (let i = 0; i < turns.length - 1; i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let k = 0; k < each; k++) {
      const t = k / each;
      const soft = (axis: 0 | 1) =>
        0.5 * (2 * p1[axis] + (p2[axis] - p0[axis]) * t + (2 * p0[axis] - 5 * p1[axis] + 4 * p2[axis] - p3[axis]) * t * t + (3 * p1[axis] - p0[axis] - 3 * p2[axis] + p3[axis]) * t ** 3);
      out.push(soft(0), soft(1), 0.5);
    }
  }
  const [x, y] = at(turns.length - 1);
  return [...out, x, y, 0.5];
}

/** "ورد", roses, on the handwriting sheet. Written the same way whatever the language of the page. */
export const reedWord = (scale: number, x: number, y: number): El[] =>
  LETTERS.map((turns, i) => ({
    ...inkEl(trace(turns.map(([a, b]) => [x + a * scale, y + b * scale] as const)), { mode: 'reed', color: INK, width: 5 * scale }, 0.1),
    id: `reed-${i}`,
    seed: i,
  }));

/** Three small pictures of how a board travels. */
export function sharingSketches(lang: Lang): Record<'link' | 'file' | 'offline', El[]> {
  return {
    link: drawing('link', lang, (b) => {
      b.shape({ x: 26, y: 40, w: 150, h: 84 }, ['خطة الرحلة', 'Trip plan'], undefined, { status: 'ready', kind: 'round', fontSize: 24 });
      b.note({ x: 208, y: 66, w: 92, h: 74 }, ['متى؟', 'When?'], undefined, { fill: '#ffec99', fontSize: 23, align: 'center' });
    }),
    file: drawing('file', lang, (b) => {
      b.shape({ x: 20, y: 20, w: 280, h: 146 }, undefined, undefined, { kind: 'round' });
      b.line([22, 50, 298, 50], { strokeWidth: 1.6 });
      for (const [i, fill] of ['#ffc9c9', '#ffec99', '#b2f2bb'].entries()) {
        b.shape({ x: 34 + i * 20, y: 29, w: 13, h: 13 }, undefined, undefined, { kind: 'ellipse', fill, fillStyle: 'solid', strokeWidth: 1.4 });
      }
      b.shape({ x: 48, y: 82, w: 84, h: 52 }, undefined, undefined, { status: 'progress' });
      b.shape({ x: 192, y: 82, w: 84, h: 52 }, undefined, undefined, { status: 'done' });
      b.line([138, 108, 186, 108], { endHead: 'arrow' });
    }),
    offline: drawing('offline', lang, (b) => {
      b.shape({ x: 150, y: 16, w: 150, h: 92 }, undefined, undefined, { kind: 'cloud', strokeStyle: 'dashed', stroke: '#868e96' });
      b.line([196, 82, 252, 38], { stroke: '#e03131', strokeWidth: 3 });
      b.shape({ x: 34, y: 28, w: 92, h: 146 }, undefined, undefined, { kind: 'round', strokeWidth: 2.2 });
      b.shape({ x: 50, y: 58, w: 60, h: 34 }, undefined, undefined, { status: 'done', strokeWidth: 1.5 });
      b.shape({ x: 50, y: 112, w: 60, h: 34 }, undefined, undefined, { status: 'progress', strokeWidth: 1.5 });
      b.line([80, 93, 80, 111], { endHead: 'arrow', strokeWidth: 1.5 });
    }),
  };
}
