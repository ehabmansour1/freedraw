import { STATUS } from '@/engine/theme';
import type { Scene, StatusKey } from '@/engine/types';
import { Board, type Words } from '../kit';

type Card = [title: Words, body: Words, tag: string];

const COLUMNS: [name: Words, rule: Words, status: StatusKey, cards: Card[]][] = [
  [['للعمل', 'To do'], ['الأهم في الأعلى', 'most important on top'], 'rule', [
    [['حجز القاعة', 'Book the hall'], ['تتسع لعشرين طاولة عرض ومنصة صغيرة', 'room for twenty tables and a small stage'], '03-02'],
    [['قائمة الضيوف', 'Guest list'], ['ثلاثة كتّاب ورسّامة قصص مصوّرة', 'three writers and a comic artist'], '03-05'],
    [['لوحات الإرشاد', 'Signs and maps'], ['من المدخل إلى كل ركن', 'from the entrance to every corner'], '03-12'],
  ]],
  [['قيد التنفيذ', 'In progress'], ['ثلاث بطاقات على الأكثر', 'three cards at most'], 'progress', [
    [['تصميم الملصق', 'Design the poster'], ['نسخة للطباعة ونسخة للشاشات', 'one version for print, one for screens'], '02-24'],
    [['مراسلة دور النشر', 'Write to the publishers'], ['ردّت خمس دور من أصل تسع', 'five of nine have answered'], '02-26'],
  ]],
  [['للمراجعة', 'In review'], ['يراجعها شخص آخر', 'checked by somebody else'], 'ready', [
    [['جدول الفعاليات', 'Programme'], ['قراءات صباحية وورش بعد الظهر', 'readings in the morning, workshops after noon'], '02-20'],
    [['نموذج تسجيل المتطوعين', 'Volunteer sign-up form'], ['الاسم والفترة المناسبة فقط', 'only a name and a time that suits'], '02-21'],
  ]],
  [['تمّ', 'Done'], ['تستحق الاحتفال', 'worth a small celebration'], 'done', [
    [['اختيار الموعد', 'Pick the date'], ['أسبوع بلا اختبارات ولا إجازات', 'a week without exams or holidays'], '02-02'],
    [['تشكيل الفريق', 'Build the team'], ['ستة أشخاص، ولكل ركن مسؤول', 'six people, one in charge of each corner'], '02-06'],
    [['اعتماد الميزانية', 'Budget approved'], ['مع مبلغ صغير للمفاجآت', 'with a little left for surprises'], '02-11'],
  ]],
];

const WIDTH = 370;
const PITCH = 400;
const CARD = 128;

export function build(): Scene {
  const b = new Board('kanban', ['لوحة المهام', 'Task board']);
  b.heading(40, 20, ['لوحة المهام', 'Task board'], ['معرض الكتاب المدرسي: اسحب البطاقة إلى العمود التالي كلما تقدّم العمل', 'School book fair: drag a card to the next column as the work moves on']);
  COLUMNS.forEach(([name, rule, status, cards], i) => {
    const x = 40 + i * PITCH;
    const { fill, stroke } = STATUS[status];
    b.lane({ x, y: 160, w: WIDTH, h: 628 }, ['', ''], () => {
      b.shape({ x: x + 18, y: 178, w: WIDTH - 36, h: 104 }, name, rule, { fill, fillStyle: 'hachure', stroke, fontSize: 26 });
      cards.forEach(([title, body, tag], j) => {
        b.note({ x: x + 24, y: 306 + j * (CARD + 26), w: WIDTH - 48, h: CARD }, title, body, { tag, fill, stroke });
      });
    });
  });
  return b.scene();
}
