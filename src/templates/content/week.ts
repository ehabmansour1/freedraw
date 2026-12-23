import type { Scene } from '@/engine/types';
import { Board, type Words } from '../kit';

const DAYS: Words[] = [
  ['الأحد', 'Sunday'], ['الاثنين', 'Monday'], ['الثلاثاء', 'Tuesday'], ['الأربعاء', 'Wednesday'], ['الخميس', 'Thursday'], ['الجمعة', 'Friday'], ['السبت', 'Saturday'],
];
const NONE: Words = ['', ''];

const PLAN: [name: Words, cells: Words[]][] = [
  [['الصباح', 'Morning'], [
    ['مراجعة خطة الأسبوع', 'Go through the week'], ['تقرير الربع الأول', 'First-quarter report'], ['اجتماع الفريق 10:00', 'Team meeting 10:00'], ['تقرير الربع الأول', 'First-quarter report'],
    ['إرسال التقرير', 'Send the report'], ['إفطار مع العائلة', 'Breakfast with the family'], ['رياضة في الهواء الطلق', 'Exercise outdoors'],
  ]],
  [['بعد الظهر', 'Afternoon'], [
    ['الردّ على الرسائل', 'Answer messages'], ['مكالمة المورّد 13:30', 'Supplier call 13:30'], NONE, ['ورشة التصميم', 'Design workshop'], ['ترتيب ملفات الشهر', 'File the month’s papers'], ['زيارة الجدّ', 'Visit grandfather'], ['تسوّق الأسبوع', 'Weekly shopping'],
  ]],
  [['المساء', 'Evening'], [
    ['مشي نصف ساعة', 'Walk for half an hour'], NONE, ['درس الخط 18:00', 'Calligraphy class 18:00'], ['مشي نصف ساعة', 'Walk for half an hour'], ['عشاء مع الأصدقاء', 'Dinner with friends'], ['قراءة', 'Read'], ['التحضير للأحد', 'Get ready for Sunday'],
  ]],
];

const HABITS: Words[] = [['نوم مبكر', 'Early to bed'], ['ماء كافٍ', 'Enough water'], ['عشرون صفحة', 'Twenty pages'], ['بلا هاتف بعد العاشرة', 'No phone after ten']];

const HEAD = 150;
const DAY = 196;

export function build(): Scene {
  const b = new Board('week', ['خطة الأسبوع', 'Weekly plan']);
  b.heading(40, 20, ['خطة الأسبوع', 'Weekly plan'], ['ابدأ بثلاثة أمور مهمة، ثم وزّع الباقي على الأيام', 'Start with three things that matter, then spread the rest over the days']);

  const goals: [Words, Words][] = [
    [['إنهاء تقرير الربع الأول', 'Finish the first-quarter report'], ['نسخة نهائية قبل ظهر الخميس', 'final version before noon on Thursday']],
    [['ثلاث جلسات رياضة', 'Three workouts'], ['قصيرة تكفي، المهم الاستمرار', 'short ones count, keeping on matters']],
    [['وقت بلا شاشات', 'Time without screens'], ['مساء الجمعة كله', 'all of Friday evening']],
  ];
  goals.forEach(([title, body], i) => {
    const x = 40 + i * 516;
    b.number(x, 166, i + 1, '#ffec99', '#f08c00');
    b.shape({ x: x + 80, y: 149, w: 408, h: 100 }, title, body, { kind: 'round', align: 'start', fontSize: 24 });
  });

  b.table(40, 276, [HEAD, ...DAYS.map(() => DAY)], [[NONE, ...DAYS], ...PLAN.map(([name, cells]) => [name, ...cells])], { rowH: 84, fill: '#a5d8ff', fontSize: 18 });

  b.text(44, 652, ['عادات أتابعها', 'Habits to keep'], { fontSize: 27, underline: true, stroke: '#2f9e44' });
  b.table(40, 712, [222, ...DAYS.map(() => 88)], [[NONE, ...DAYS], ...HABITS.map((h) => [h, ...DAYS.map(() => NONE)])], { rowH: 50, fill: '#b2f2bb', fontSize: 14 });
  b.note({ x: 926, y: 660, w: 290, h: 302 }, ['لا أنسى', 'Not to forget'], ['شراء هدية النجاح\nتجديد بطاقة المكتبة\nسقي النباتات يوم الثلاثاء', 'Buy the graduation gift\nRenew the library card\nWater the plants on Tuesday'], { fill: '#ffec99', stroke: '#f08c00', fontSize: 24 });
  b.note({ x: 1252, y: 660, w: 310, h: 302 }, ['في نهاية الأسبوع', 'When the week ends'], ['ما الذي سار جيدًا؟\nما الذي أؤجّله من دون ندم؟\nما أول شيء للأسبوع القادم؟', 'What went well?\nWhat can wait without regret?\nWhat comes first next week?'], { fill: '#fcc2d7', stroke: '#c2255c', fontSize: 24 });
  return b.scene();
}
