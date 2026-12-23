import type { El, Scene } from '@/engine/types';
import { Board, type Words } from '../kit';

export function build(): Scene {
  const b = new Board('decision', ['شجرة القرار', 'Decision tree']);
  b.heading(40, 10, ['شجرة القرار', 'Decision tree'], ['هل أقبل المشروع الجديد؟ أجب عن سؤال واحد في كل مرة', 'Should I take on the new project? Answer one question at a time']);
  const ask = (cx: number, cy: number, title: Words): El => b.shape({ x: cx - 160, y: cy - 90, w: 320, h: 180 }, title, undefined, { kind: 'diamond', status: 'rule', fontSize: 24 });
  const end = (cx: number, cy: number, title: Words, body: Words, status: 'done' | 'blocked' | 'progress' | 'ready'): El =>
    b.shape({ x: cx - 145, y: cy - 56, w: 290, h: 112 }, title, body, { kind: 'round', status, fontSize: 24 });
  const yes: Words = ['نعم', 'yes'];
  const no: Words = ['لا', 'no'];
  // Every branch turns once: the horizontal part is wide enough for its label.
  const LEFT = 695;
  const RIGHT = 1575;
  const MIDDLE = (LEFT + RIGHT) / 2;
  const PAY = LEFT - 260;

  const start = b.shape({ x: MIDDLE - 160, y: 146, w: 320, h: 96 }, ['وصل عرض مشروع جديد', 'A new project comes in'], undefined, { kind: 'ellipse', fill: '#fcc2d7', fillStyle: 'hachure', fontSize: 23 });
  const time = ask(MIDDLE, 380, ['هل لديّ وقت كافٍ؟', 'Do I have the time?']);
  const goal = ask(LEFT, 590, ['هل يخدم أهدافي؟', 'Does it serve my goals?']);
  const shift = ask(RIGHT, 590, ['هل يمكن تأجيل غيره؟', 'Can something else wait?']);
  const pay = ask(PAY, 830, ['هل المقابل عادل؟', 'Is the pay fair?']);
  const accept = end(PAY - 250, 1056, ['أقبله', 'Accept'], ['مع موعد بدء واضح', 'with a clear start date'], 'done');
  const talk = end(PAY + 250, 1056, ['أتفاوض', 'Negotiate'], ['على المقابل أو على النطاق', 'on the pay or on the scope'], 'progress');
  const thanks = end(LEFT + 260, 830, ['أعتذر بلطف', 'Decline politely'], ['وأقترح من يناسبه المشروع', 'and suggest somebody it suits'], 'blocked');
  const later = end(RIGHT - 250, 830, ['أقترح موعدًا آخر', 'Offer a later date'], ['بعد إنهاء العمل الحالي', 'once the current work is done'], 'ready');
  const never = end(RIGHT + 250, 830, ['أعتذر الآن', 'Decline now'], ['الرفض المبكر أفضل من التأخير', 'an early no beats a late delivery'], 'blocked');

  const down = { from: [0.5, 1] as [number, number], to: [0.5, 0] as [number, number] };
  const branch = (from: El, to: El, side: 0 | 1, label: Words) => {
    const flat = Math.abs(to.x + to.w / 2 - from.x - side * from.w);
    b.link(from, to, 'flow', { from: [side, 0.5], to: [0.5, 0], routing: 'elbow', label, labelAt: flat / 2 / (flat + to.y - from.y - from.h / 2) });
  };
  b.link(start, time, 'flow', down);
  branch(time, goal, 0, yes);
  branch(time, shift, 1, no);
  branch(goal, pay, 0, yes);
  branch(goal, thanks, 1, no);
  branch(shift, later, 0, yes);
  branch(shift, never, 1, no);
  branch(pay, accept, 0, yes);
  branch(pay, talk, 1, no);

  b.note({ x: RIGHT - 170, y: 986, w: 340, h: 140 }, ['قبل أن تقرّر', 'Before you decide'], ['نم على القرار ليلة واحدة، ثم اقرأ الشجرة من جديد', 'Sleep on it for one night, then read the tree again'], { fill: '#ffec99', stroke: '#f08c00', fontSize: 25 });
  return b.scene();
}
