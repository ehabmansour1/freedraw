import type { Scene } from '@/engine/types';
import { Board, type Words } from '../kit';

const COLUMNS: [name: Words, question: Words, fill: string, stroke: string, notes: [text: Words, votes: number][]][] = [
  [['ما نجح', 'What went well'], ['نحتفظ به', 'keep doing it'], '#b2f2bb', '#2f9e44', [
    [['اجتماع صباحي من عشر دقائق', 'A ten-minute meeting each morning'], 3], [['تجربة النسخة مع عملاء حقيقيين', 'Trying the version with real customers'], 2], [['توزيع واضح للأدوار', 'Everyone knew their part'], 0],
  ]],
  [['ما تعثّر', 'What got stuck'], ['بلا لوم لأحد', 'without blaming anyone'], '#ffc9c9', '#e03131', [
    [['تغيّرت المتطلبات في منتصف الطريق', 'Requirements changed halfway'], 4], [['مراجعات تأخرت يومين', 'Reviews two days late'], 2], [['ملفات في أماكن كثيرة', 'Files in too many places'], 1],
  ]],
  [['ما تعلّمناه', 'What we learned'], ['ولو كان صغيرًا', 'however small'], '#a5d8ff', '#1971c2', [
    [['السؤال المبكر يوفّر أسبوعًا', 'Asking early saves a week'], 3], [['نموذج ورقي يكفي للبداية', 'Paper is enough to start with'], 1], [['التوثيق أثناء العمل أسهل', 'Writing it down on the way is easier'], 0],
  ]],
  [['ما سنجرّبه', 'What we will try'], ['تجربة واحدة تكفي', 'one is enough'], '#ffec99', '#f08c00', [
    [['يوم في الأسبوع بلا اجتماعات', 'One day a week without meetings'], 4], [['مراجعة خلال أربع ساعات', 'Reviews within four hours'], 3], [['لوحة واحدة للجميع', 'One board for everybody'], 1],
  ]],
];

const WIDTH = 400;
const PITCH = 424;
const NOTE = 130;

export function build(): Scene {
  const b = new Board('retro', ['مراجعة الفريق', 'Team retrospective']);
  b.heading(40, 10, ['مراجعة الفريق', 'Team retrospective'], ['خمس دقائق للكتابة، وعشر للنقاش، ثم يصوّت كل واحد بثلاث نقاط', 'Five minutes to write, ten to talk, then three votes each']);
  COLUMNS.forEach(([name, question, fill, stroke, notes], i) => {
    const x = 40 + i * PITCH;
    b.lane({ x, y: 156, w: WIDTH, h: 590 }, name, () => {
      b.text(x + 20, 204, question, { fontSize: 17, font: 'sans', stroke: '#495057' });
      notes.forEach(([text, votes], j) => {
        const y = 256 + j * (NOTE + 30);
        b.note({ x: x + 30, y, w: WIDTH - 60, h: NOTE }, text, undefined, { fill, stroke, fontSize: 25, align: 'center' });
        for (let v = 0; v < votes; v++) {
          b.shape({ x: x + 46 + v * 26, y: y + NOTE - 30, w: 18, h: 18 }, undefined, undefined, { kind: 'ellipse', fill: stroke, fillStyle: 'solid', stroke, strokeWidth: 1.2 });
        }
      });
    }, { stroke });
  });
  b.text(44, 782, ['ما سنفعله قبل المراجعة القادمة', 'What we will do before the next one'], { fontSize: 27, underline: true });
  b.table(40, 844, [900, 420, 352], [
    [['الخطوة', 'Step'], ['من يتولاها', 'Who'], ['الموعد', 'By when']],
    [['تثبيت يوم الثلاثاء يومًا بلا اجتماعات في تقويم الفريق', 'Block Tuesday as a day without meetings in the team calendar'], ['منسّق الفريق', 'Team coordinator'], ['هذا الأسبوع', 'This week']],
    [['الاتفاق على من يراجع كل نوع من العمل', 'Agree on who reviews which kind of work'], ['قائد التطوير', 'Lead developer'], ['قبل بدء الدورة', 'Before the next cycle']],
    [['نقل الملفات إلى مكان واحد وإغلاق القديم', 'Move the files to one place and close the old ones'], ['الجميع', 'Everyone'], ['نهاية الشهر', 'End of the month']],
  ], { fill: '#dee2e6', fontSize: 19, rowH: 50 });
  return b.scene();
}
