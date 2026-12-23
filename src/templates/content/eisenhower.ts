import type { Scene } from '@/engine/types';
import { Board, type Words } from '../kit';

const W = 600;
const H = 380;
const X = 110;
const Y = 200;
const GAP = 22;

const QUARTERS: [name: Words, about: Words, fill: string, stroke: string, notes: Words[]][] = [
  [['افعلها الآن', 'Do it now'], ['لها موعد قريب وأثر كبير', 'close deadline, large effect'], '#ffc9c9', '#e03131', [
    ['تسليم العرض قبل الظهر', 'Hand in the offer before noon'], ['إصلاح نظام الحجز', 'Repair the booking system'],
  ]],
  [['حدّد لها موعدًا', 'Give it a date'], ['هنا ينمو العمل بهدوء', 'where work grows quietly'], '#a5d8ff', '#1971c2', [
    ['خطة تدريب الفريق', 'Training plan for the team'], ['زيارة أهم ثلاثة عملاء', 'Visit the three main customers'],
  ]],
  [['فوّضها', 'Hand it over'], ['يستطيع غيرك إنجازها', 'someone else can do it'], '#ffec99', '#f08c00', [
    ['تأكيد حجز القاعة', 'Confirm the meeting room'], ['الردّ على الاستفسارات', 'Answer general questions'],
  ]],
  [['استغنِ عنها', 'Let it go'], ['لن يلاحظ أحد غيابها', 'nobody will miss it'], '#dee2e6', '#495057', [
    ['تقرير لا يقرؤه أحد', 'A report nobody reads'], ['اجتماع بلا جدول أعمال', 'A meeting without an agenda'],
  ]],
];

export function build(): Scene {
  const b = new Board('eisenhower', ['مصفوفة الأولويات', 'Priority matrix']);
  b.heading(X, 14, ['مصفوفة الأولويات', 'Priority matrix'], ['اكتب مهامك، ثم اسأل عن كل واحدة: هل هي مهمة؟ وهل هي عاجلة؟', 'Write down your tasks, then ask of each one: is it important, and is it urgent?']);
  const axis = { fontSize: 25, align: 'center' as const };
  b.text(X + W / 2, Y - 50, ['عاجل', 'Urgent'], axis);
  b.text(X + W * 1.5 + GAP, Y - 50, ['غير عاجل', 'Not urgent'], axis);
  b.text(X - 100, Y + H / 2 - 18, ['مهم', 'Important'], { ...axis, w: 140, angle: -Math.PI / 2 });
  b.text(X - 100, Y + H * 1.5 + GAP - 18, ['غير مهم', 'Not important'], { ...axis, w: 140, angle: -Math.PI / 2 });
  QUARTERS.forEach(([name, about, fill, stroke, notes], i) => {
    const x = X + (i % 2) * (W + GAP);
    const y = Y + Math.floor(i / 2) * (H + GAP);
    b.lane({ x, y, w: W, h: H }, ['', ''], () => {
      b.shape({ x: x + 22, y: y + 22, w: 258, h: 108 }, name, about, { kind: 'round', fill, fillStyle: 'hachure', stroke, fontSize: 27 });
      notes.forEach((text, j) => b.note({ x: x + 48 + j * 262, y: y + 164 + j * 22, w: 236, h: 150 }, text, undefined, { fill, stroke, fontSize: 25, align: 'center' }));
    }, { fill, fillStyle: 'solid', stroke });
  });
  return b.scene();
}
