import type { Scene } from '@/engine/types';
import { Board, type Words } from '../kit';

const STEPS: [name: Words, about: Words, time: Words, fill: string][] = [
  [['التمهيد', 'Warm-up'], ['كوب ماء بارد على الطاولة: من أين جاءت القطرات على جداره؟', 'A cold glass on the table: where do the drops outside come from?'], ['5 دقائق', '5 minutes'], '#ffec99'],
  [['العرض', 'Explain'], ['رسم الدورة خطوة خطوة مع أسئلة قصيرة', 'Draw the cycle step by step, with short questions'], ['12 دقيقة', '12 minutes'], '#a5d8ff'],
  [['التجربة', 'Experiment'], ['ماء دافئ في وعاء مغطّى، وثلج فوق الغطاء', 'Warm water in a covered bowl, ice on the lid'], ['15 دقيقة', '15 minutes'], '#b2f2bb'],
  [['التقويم', 'Check'], ['بطاقة خروج: اشرح المطر في جملتين', 'Exit card: explain rain in two sentences'], ['8 دقائق', '8 minutes'], '#fcc2d7'],
  [['الواجب', 'Homework'], ['راقب السماء ثلاثة أيام وارسم ما تراه', 'Watch the sky for three days and draw it'], ['في البيت', 'at home'], '#d0bfff'],
];

const X = 40;
const HALF = 800;
const END = X + HALF + 40;

/** The drawing for the blackboard: sea, sun, cloud and mountain with the four steps of the cycle. */
function drawing(b: Board, x: number, y: number) {
  const blue = '#1971c2';
  const sun = { x: x + 120, y: y + 120 };
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    b.line([sun.x + Math.cos(a) * 58, sun.y + Math.sin(a) * 58, sun.x + Math.cos(a) * 78, sun.y + Math.sin(a) * 78], { stroke: '#f08c00', strokeWidth: 2.6, groups: ['sun'] });
  }
  b.shape({ x: sun.x - 46, y: sun.y - 46, w: 92, h: 92 }, ['الشمس', 'Sun'], undefined, { kind: 'ellipse', fill: '#ffec99', fillStyle: 'solid', stroke: '#f08c00', fontSize: 22, groups: ['sun'] });
  const sea = b.shape({ x: x + 24, y: y + 404, w: 400, h: 96 }, ['البحر', 'Sea'], undefined, { fill: '#a5d8ff', fillStyle: 'hachure', stroke: blue, fontSize: 28 });
  const cloud = b.shape({ x: x + 400, y: y + 62, w: 270, h: 130 }, ['غيمة', 'Cloud'], undefined, { kind: 'cloud', fill: '#dee2e6', fillStyle: 'solid', stroke: '#495057', fontSize: 26 });
  const hill = b.shape({ x: x + 480, y: y + 290, w: 296, h: 210 }, ['جبل', 'Mountain'], undefined, { kind: 'triangle', fill: '#b2f2bb', fillStyle: 'hachure', stroke: '#2f9e44', fontSize: 26 });
  b.link(sea, cloud, 'plain', { from: [0.42, 0], to: [0.06, 0.62], endHead: 'arrow', stroke: '#e03131', strokeWidth: 2.4, bend: -34, label: ['1. تبخّر', '1. Evaporation'], fontSize: 20 });
  b.text(x + 535, y + 22, ['2. تكثّف', '2. Condensation'], { fontSize: 21, align: 'center', stroke: '#495057' });
  for (let i = 0; i < 4; i++) {
    b.line([x + 478 + i * 40, y + 200 + (i % 2) * 8, x + 470 + i * 40, y + 232 + (i % 2) * 8], { stroke: blue, strokeWidth: 2.6, groups: ['rain'] });
  }
  b.text(x + 706, y + 208, ['3. هطول', '3. Rain'], { fontSize: 21, align: 'center', stroke: blue });
  b.link(hill, sea, 'plain', { from: [0.1, 0.8], to: [1, 0.3], endHead: 'arrow', stroke: blue, strokeWidth: 2.4 });
  b.text(x + 432, y + 372, ['4. جريان', '4. Flow'], { fontSize: 21, align: 'center', stroke: blue });
}

export function build(): Scene {
  const b = new Board('lesson', ['خطة درس', 'Lesson plan']);
  b.heading(X, 10, ['خطة درس: دورة الماء', 'Lesson plan: the water cycle'], ['حصة واحدة يخرج منها الطالب وهو يعرف من أين يأتي المطر', 'One lesson, after which every pupil knows where rain comes from']);
  b.table(X, 156, [140, 260, 140, 260], [
    [['المادة', 'Subject'], ['العلوم', 'Science'], ['الصف', 'Class'], ['الخامس', 'Year 5']],
    [['المدة', 'Length'], ['40 دقيقة', '40 minutes'], ['الأدوات', 'Materials'], ['وعاء، غطاء، ثلج', 'bowl, lid, ice']],
  ], { header: false, rowH: 50, fontSize: 18 });

  b.text(X + 4, 288, ['في نهاية الدرس يستطيع الطالب أن', 'By the end, pupils can'], { fontSize: 27, underline: true });
  const goals: [Words, Words][] = [
    [['يرتّب مراحل دورة الماء', 'put the steps of the cycle in order'], ['تبخّر ثم تكثّف ثم هطول ثم جريان', 'evaporation, condensation, rain, flow']],
    [['يشرح لماذا تتكوّن الغيوم', 'explain why clouds form'], ['بكلماته هو، لا بنص الكتاب', 'in their own words, not the book’s']],
    [['يربط الدورة بحياته اليومية', 'connect it to daily life'], ['بخار المطبخ، وندى الصباح', 'kitchen steam, morning dew']],
  ];
  goals.forEach(([title, body], i) => {
    const y = 350 + i * 116;
    b.number(X, y + 17, i + 1, '#b2f2bb', '#2f9e44');
    b.shape({ x: X + 84, y, w: HALF - 84, h: 100 }, title, body, { kind: 'round', align: 'start', fontSize: 24 });
  });

  b.lane({ x: END, y: 156, w: HALF, h: 526 }, ['', ''], () => drawing(b, END, 156));

  const width = 304;
  const cards = STEPS.map(([name, about, time, fill], i) => {
    const x = X + i * (width + 30);
    const card = b.shape({ x, y: 736, w: width, h: 158 }, name, about, { fill, fillStyle: 'hachure', fontSize: 27 });
    b.shape({ x: x + width / 2 - 64, y: 910, w: 128, h: 46 }, undefined, time, { kind: 'round', fontSize: 21 });
    return card;
  });
  cards.slice(1).forEach((card, i) => b.link(cards[i], card, 'flow', { from: [1, 0.5], to: [0, 0.5] }));
  return b.scene();
}
