import type { Scene } from '@/engine/types';
import { Board, type Words } from '../kit';

const W = 640;
const H = 372;
const X = 96;
const Y = 190;

const QUARTERS: [name: Words, question: Words, fill: string, stroke: string, notes: Words[]][] = [
  [['نقاط القوة', 'Strengths'], ['ما الذي نجيده أكثر من غيرنا؟', 'What do we do better than others?'], '#b2f2bb', '#2f9e44', [
    ['قهوة تُحمَّص في المكان نفسه', 'Coffee roasted on the spot'], ['زبائن الحي يعرفوننا بالاسم', 'The neighbours know us by name'], ['ركن هادئ للقراءة', 'A quiet corner for reading'],
  ]],
  [['نقاط الضعف', 'Weaknesses'], ['أين نخسر الوقت أو المال؟', 'Where do we lose time or money?'], '#ffec99', '#f08c00', [
    ['مساحة صغيرة وقت الذروة', 'Too little space at busy hours'], ['نعتمد على مورّد واحد', 'We depend on one supplier'], ['لا طلبات عبر الهاتف بعد', 'No phone orders yet'],
  ]],
  [['الفرص', 'Opportunities'], ['ما الذي يتغيّر حولنا لصالحنا؟', 'What is changing in our favour?'], '#a5d8ff', '#1971c2', [
    ['مكتب جديد يفتح في الشارع', 'A new office opens on the street'], ['ورش تحضير القهوة رائجة', 'Coffee workshops are popular'], ['توصيل بالدراجة إلى الجوار', 'Bicycle delivery nearby'],
  ]],
  [['التهديدات', 'Threats'], ['ما الذي قد يفاجئنا؟', 'What could take us by surprise?'], '#ffc9c9', '#e03131', [
    ['ارتفاع سعر البن', 'Coffee beans get dearer'], ['سلسلة كبيرة قريبة منا', 'A big chain close by'], ['أعمال الطريق في الصيف', 'Road works in summer'],
  ]],
];

export function build(): Scene {
  const b = new Board('swot', ['التحليل الرباعي', 'SWOT analysis']);
  b.heading(X, 14, ['التحليل الرباعي', 'SWOT analysis'], ['مقهى الحي يستعد لعامه الثاني: ما عندنا، وما ينتظرنا', 'A neighbourhood café before its second year: what we have, and what awaits us']);
  const side = (text: Words, x: number, y: number) => b.text(x, y, text, { fontSize: 22, align: 'center', stroke: '#495057' });
  side(['ما يساعدنا', 'Helps us'], X + W / 2, Y - 46);
  side(['ما يعيقنا', 'Holds us back'], X + W * 1.5 + 24, Y - 46);
  // Along the side, turned like the title of an axis.
  for (const [i, text] of ([['من داخلنا', 'From inside'], ['من حولنا', 'From outside']] as Words[]).entries()) {
    b.text(X - 86, Y + H / 2 - 17 + i * (H + 24), text, { fontSize: 22, align: 'center', w: 120, angle: -Math.PI / 2, stroke: '#495057' });
  }
  QUARTERS.forEach(([name, question, fill, stroke, notes], i) => {
    const x = X + (i % 2) * (W + 24);
    const y = Y + Math.floor(i / 2) * (H + 24);
    b.lane({ x, y, w: W, h: H }, name, () => {
      b.text(x + 20, y + 50, question, { fontSize: 18, font: 'sans', stroke: '#495057' });
      notes.forEach((text, j) => {
        const at = [[24, 100], [230, 128], [436, 100]][j];
        b.note({ x: x + at[0], y: y + at[1], w: 182, h: 150 }, text, undefined, { fill, stroke, fontSize: 22, align: 'center' });
      });
      b.text(x + 24, y + H - 58, ['أضف ملاحظاتك هنا', 'Add your own notes here'], { fontSize: 16, font: 'sans', stroke: '#868e96' });
    }, { fill, fillStyle: 'solid', stroke });
  });
  return b.scene();
}
