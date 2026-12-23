import type { Scene } from '@/engine/types';
import { Board, type Words } from '../kit';

type Mood = 1 | 0 | -1;

interface Stage {
  name: Words;
  does: Words;
  /** Height on the curve, 0 at the bottom and 1 at the top. */
  mood: number;
  face: Mood;
  feels: Words;
  pain: Words;
  idea: Words;
}

const STAGES: Stage[] = [
  { name: ['يبحث', 'Searches'], does: ['يقارن المواعيد والأسعار بين موقعين', 'compares times and prices on two sites'], mood: 0.62, face: 0, feels: ['متحمّس لكنه متردد', 'keen but unsure'], pain: ['الأسعار تتغيّر بعد التسجيل', 'prices change after signing in'], idea: ['سعر نهائي من أول شاشة', 'the final price on the first screen'] },
  { name: ['يحجز', 'Books'], does: ['يختار المقعد ويدفع من الهاتف', 'picks a seat and pays by phone'], mood: 0.2, face: -1, feels: ['قلق من الخطأ', 'afraid of a mistake'], pain: ['نموذج طويل ومهلة قصيرة', 'a long form, a short time limit'], idea: ['حفظ بيانات المسافر', 'remember the traveller’s details'] },
  { name: ['يستعدّ', 'Gets ready'], does: ['يحفظ التذكرة ويرتّب وصوله إلى المحطة', 'saves the ticket, plans the way to the station'], mood: 0.5, face: 0, feels: ['يراجع كل شيء مرتين', 'checks everything twice'], pain: ['لا يعرف أي رصيف', 'does not know the platform'], idea: ['تذكير قبل ساعة ومعه الرصيف', 'a reminder with the platform, an hour before'] },
  { name: ['يسافر', 'Travels'], does: ['يجلس بجانب النافذة ويقرأ', 'sits by the window and reads'], mood: 0.92, face: 1, feels: ['مرتاح', 'relaxed'], pain: ['الشبكة تنقطع في الطريق', 'the signal drops on the way'], idea: ['مكتبة صغيرة تعمل بلا شبكة', 'a small library that works offline'] },
  { name: ['يصل', 'Arrives'], does: ['يخرج من المحطة ويقيّم الرحلة', 'leaves the station and rates the trip'], mood: 0.78, face: 1, feels: ['سعيد وسيعيدها', 'happy, would do it again'], pain: ['لا لوحات نحو الحافلات', 'no signs to the buses'], idea: ['خريطة الخروج مع التذكرة', 'an exit map with the ticket'] },
];

const X = 40;
const LABEL = 190;
const PITCH = 306;
const BOX = 282;
const CURVE = { top: 452, h: 190 };

/** Two eyes and a mouth that bends up, stays level or bends down. */
function face(b: Board, cx: number, cy: number, mood: Mood, group: string) {
  const o = { groups: [group] };
  const fill = mood > 0 ? '#b2f2bb' : mood ? '#ffc9c9' : '#ffec99';
  b.shape({ x: cx - 30, y: cy - 30, w: 60, h: 60 }, undefined, undefined, { ...o, kind: 'ellipse', fill, fillStyle: 'solid' });
  for (const side of [-10, 10]) b.shape({ x: cx + side - 2.5, y: cy - 11, w: 5, h: 7 }, undefined, undefined, { ...o, kind: 'ellipse', fill: '#1e1e1e', fillStyle: 'solid', roughness: 0 });
  const mouth = Array.from({ length: 9 }, (_, i) => (i - 4) / 4).flatMap((t) => [14 + t * 14, mood > 0 ? 9 * (1 - t * t) : mood ? 9 * t * t : 0, 0.5]);
  b.pen(cx - 14, cy + 8, mouth, { ...o, strokeWidth: 2.6 });
}

export function build(): Scene {
  const b = new Board('journey', ['رحلة المستخدم', 'User journey']);
  b.heading(X, 10, ['رحلة المستخدم', 'User journey'], ['مسافر يشتري أول تذكرة قطار: ماذا يفعل، وبمَ يشعر، وأين نستطيع أن نساعد', 'Buying a first train ticket: what the traveller does and feels, and where we can help']);
  const right = X + LABEL + PITCH * STAGES.length;
  const row = (y: number, h: number, name: Words, about: Words) => {
    b.text(X, y + h / 2 - 32, name, { fontSize: 25 });
    b.text(X, y + h / 2 + 6, about, { fontSize: 15, font: 'sans', stroke: '#868e96', w: LABEL - 20 });
  };
  row(262, 136, ['ماذا يفعل', 'What they do'], ['خطوة واحدة في كل مرحلة', 'one step per stage']);
  row(CURVE.top, CURVE.h, ['بمَ يشعر', 'How it feels'], ['من الإحباط إلى الرضا', 'from upset to happy']);
  row(716, 110, ['ما يزعجه', 'What annoys them'], ['كما قاله هو', 'in their own words']);
  row(866, 110, ['ما نستطيع فعله', 'What we can do'], ['فكرة لكل عائق', 'one idea per problem']);
  for (const y of [424, 690]) b.line([X, y, right - 24, y], { stroke: '#ced4da', strokeWidth: 1.4, strokeStyle: 'dashed' });

  const at = STAGES.map(({ mood }, i) => ({ x: X + LABEL + i * PITCH + BOX / 2, y: CURVE.top + 30 + (1 - mood) * (CURVE.h - 60) }));
  b.line(at.flatMap((p) => [p.x, p.y]), { routing: 'curve', stroke: '#1971c2', strokeWidth: 3 });
  STAGES.forEach((s, i) => {
    const x = X + LABEL + i * PITCH;
    b.shape({ x, y: 156, w: BOX, h: 68 }, s.name, undefined, { kind: 'hexagon', fill: '#a5d8ff', fillStyle: 'hachure', fontSize: 28 });
    b.shape({ x, y: 262, w: BOX, h: 136 }, undefined, s.does, { kind: 'round', fontSize: 25 });
    face(b, at[i].x, at[i].y, s.face, `face-${i + 1}`);
    b.text(at[i].x, at[i].y + (s.mood > 0.7 ? 38 : -66), s.feels, { fontSize: 19, align: 'center' });
    b.note({ x: x + 8, y: 716, w: BOX - 16, h: 110 }, s.pain, undefined, { fill: '#ffc9c9', stroke: '#e03131', fontSize: 22, align: 'center' });
    b.note({ x: x + 8, y: 866, w: BOX - 16, h: 110 }, s.idea, undefined, { fill: '#b2f2bb', stroke: '#2f9e44', fontSize: 22, align: 'center' });
  });
  return b.scene();
}
