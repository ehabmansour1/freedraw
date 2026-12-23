import type { Box, Scene } from '@/engine/types';
import { Board, type Words } from '../kit';

const COL = 330;
const TALL = 640;
const X = 40;
const Y = 156;

interface Block {
  /** Columns from the start side, and rows of half the height of the upper part. */
  at: [col: number, row: number, cols: number, rows: number];
  name: Words;
  question: Words;
  fill: string;
  stroke: string;
  notes: Words[];
}

const MAKE = { fill: '#d0bfff', stroke: '#6741d9' };
const SELL = { fill: '#a5d8ff', stroke: '#1971c2' };
const BLOCKS: Block[] = [
  { at: [0, 0, 1, 2], name: ['الشركاء', 'Key partners'], question: ['من يساعدنا على إنجاز العمل؟', 'Who helps us make it happen?'], ...MAKE, notes: [['مطحنة قريبة', 'A local mill'], ['مزرعة ألبان', 'A dairy farm'], ['مطابخ مشتركة', 'A shared kitchen']] },
  { at: [1, 0, 1, 1], name: ['الأنشطة', 'Key activities'], question: ['ماذا نفعل كل يوم؟', 'What do we do every day?'], ...MAKE, notes: [['خبز قبل الفجر', 'Baking before dawn']] },
  { at: [1, 1, 1, 1], name: ['الموارد', 'Key resources'], question: ['على ماذا نعتمد؟', 'What do we rely on?'], ...MAKE, notes: [['خميرة عمرها عشر سنوات', 'A ten-year-old sourdough']] },
  { at: [2, 0, 1, 2], name: ['القيمة المقترحة', 'Value proposition'], question: ['لماذا يختارنا الناس؟', 'Why do people choose us?'], fill: '#ffec99', stroke: '#f08c00', notes: [['خبز دافئ مع الفطور', 'Warm bread at breakfast'], ['مكونات نعرف مصدرها', 'Ingredients we can trace'], ['طلب بدقيقة واحدة', 'Ordering in a minute']] },
  { at: [3, 0, 1, 1], name: ['العلاقة مع العملاء', 'Relationships'], question: ['كيف نبقى قريبين منهم؟', 'How do we stay close?'], ...SELL, notes: [['رغيف هدية كل شهر', 'A free loaf every month']] },
  { at: [3, 1, 1, 1], name: ['القنوات', 'Channels'], question: ['كيف نصل إليهم؟', 'How do we reach them?'], ...SELL, notes: [['توصيل ومحل صغير', 'Delivery and a small shop']] },
  { at: [4, 0, 1, 2], name: ['شرائح العملاء', 'Customer segments'], question: ['لمن نعمل؟', 'Whom do we serve?'], ...SELL, notes: [['عائلات الحي', 'Families nearby'], ['مقاهٍ صغيرة', 'Small cafés'], ['مكاتب تطلب الفطور', 'Offices ordering breakfast']] },
];

export function build(): Scene {
  const b = new Board('canvas', ['نموذج العمل التجاري', 'Business model canvas']);
  b.heading(X, 10, ['نموذج العمل التجاري', 'Business model canvas'], ['مخبز منزلي يكبر: المشروع كله في صفحة واحدة', 'A home bakery grows up: the whole business on one page']);

  const block = (box: Box, name: Words, question: Words, fill: string, stroke: string, fillIn: () => void) =>
    b.lane(box, name, () => {
      b.text(box.x + 20, box.y + 46, question, { fontSize: 16, font: 'sans', stroke: '#495057' });
      fillIn();
    }, { stroke, fill, fillStyle: 'none' });

  for (const { at: [col, row, cols, rows], name, question, fill, stroke, notes } of BLOCKS) {
    const box = { x: X + col * COL, y: Y + (row * TALL) / 2, w: cols * COL, h: (rows * TALL) / 2 };
    block(box, name, question, fill, stroke, () => {
      notes.forEach((text, i) => {
        const lean = notes.length > 1 ? (i % 2 ? 60 : 24) : 42;
        b.note({ x: box.x + lean, y: box.y + 104 + i * 172, w: 246, h: 140 }, text, undefined, { fill, stroke, fontSize: 26, align: 'center' });
      });
    });
  }
  const wide = (i: number, name: Words, question: Words, fill: string, stroke: string, notes: Words[]) => {
    const box = { x: X + i * COL * 2.5, y: Y + TALL, w: COL * 2.5, h: 230 };
    block(box, name, question, fill, stroke, () => {
      notes.forEach((text, j) => b.note({ x: box.x + 24 + j * 264, y: box.y + 88, w: 246, h: 112 }, text, undefined, { fill, stroke, fontSize: 24, align: 'center' }));
    });
  };
  wide(0, ['هيكل التكاليف', 'Cost structure'], ['علامَ ننفق أكثر؟', 'What costs the most?'], '#ffc9c9', '#e03131', [['دقيق وزبدة', 'Flour and butter'], ['إيجار المطبخ', 'Kitchen rent'], ['التوصيل', 'Delivery']]);
  wide(1, ['مصادر الإيراد', 'Revenue streams'], ['مقابل ماذا يدفعون؟', 'What do they pay for?'], '#b2f2bb', '#2f9e44', [['بيع يومي', 'Daily sales'], ['اشتراك أسبوعي', 'Weekly subscription'], ['طلبات المناسبات', 'Orders for events']]);
  return b.scene();
}
