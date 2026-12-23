import type { Scene } from '@/engine/types';
import { Board, type Words } from '../kit';

const AGENDA: [topic: Words, talk: Words, time: Words][] = [
  [['نتائج الشهر الماضي', 'Results of last month'], ['زاد عدد المشتركين، والسبب الأوضح هو الورش المفتوحة', 'More members joined, most of them through the open workshops'], ['10 د', '10 min']],
  [['مواعيد الصيف', 'Summer opening hours'], ['اقتراحان: الإغلاق ظهرًا أو البدء مبكرًا بساعتين', 'Two options: close at noon, or start two hours earlier'], ['15 د', '15 min']],
  [['ركن الأطفال الجديد', 'The new children’s corner'], ['المكان متفق عليه، وبقي الأثاث والإضاءة', 'The place is settled; furniture and light are still open'], ['20 د', '20 min']],
];

const X = 40;
const W = 1320;

export function build(): Scene {
  const b = new Board('minutes', ['محضر اجتماع', 'Meeting minutes']);
  b.heading(X, 10, ['محضر اجتماع', 'Meeting minutes'], ['اكتب القرارات والمهام أثناء الاجتماع، وأرسله في اليوم نفسه', 'Write decisions and tasks down during the meeting, and send it the same day']);
  b.table(X, 156, [180, 480, 180, 480], [
    [['الموضوع', 'Subject'], ['الاجتماع الشهري للفريق', 'Monthly team meeting'], ['التاريخ', 'Date'], ['الثلاثاء، 10:00 – 10:45', 'Tuesday, 10:00 – 10:45']],
    [['المكان', 'Place'], ['قاعة الاجتماعات، ورابط لمن هم خارج المكتب', 'Meeting room, with a link for those away'], ['كاتب المحضر', 'Notes by'], ['يتناوب عليه الجميع', 'Everyone in turn']],
    [['الحضور', 'Present'], ['المديرة، ومنسّق البرامج، وفريق الاستقبال', 'Director, programme coordinator, front desk'], ['اعتذر', 'Apologies'], ['مسؤول الصيانة', 'Maintenance']],
  ], { header: false, rowH: 50, fontSize: 18 });

  b.text(X + 4, 340, ['جدول الأعمال', 'Agenda'], { fontSize: 29, underline: true, stroke: '#1971c2' });
  AGENDA.forEach(([topic, talk, time], i) => {
    const y = 402 + i * 114;
    b.number(X, y + 17, i + 1, '#a5d8ff', '#1971c2');
    b.shape({ x: X + 80, y, w: 660, h: 100 }, topic, talk, { kind: 'round', align: 'start', fontSize: 24 });
    b.shape({ x: X + 756, y: y + 24, w: 84, h: 52 }, undefined, time, { kind: 'round', fill: '#dee2e6', fillStyle: 'hachure', fontSize: 21 });
  });

  b.text(X + 904, 340, ['القرارات', 'Decisions'], { fontSize: 29, underline: true, stroke: '#2f9e44' });
  const decided: Words[] = [['نبدأ في الثامنة صباحًا طوال الصيف', 'We start at eight all summer'], ['ورشة مفتوحة كل أسبوعين', 'An open workshop every two weeks'], ['أثاث الركن من ميزانية هذا الربع', 'Corner furniture from this quarter’s budget']];
  decided.forEach((text, i) => b.note({ x: X + 900, y: 402 + i * 114, w: 420, h: 98 }, text, undefined, { status: 'done', fontSize: 23, align: 'center' }));

  b.text(X + 4, 764, ['المهام', 'Action items'], { fontSize: 29, underline: true, stroke: '#f08c00' });
  b.table(X, 828, [640, 260, 210, 210], [
    [['المهمة', 'Task'], ['المسؤول', 'Owner'], ['الموعد', 'Due'], ['الحالة', 'Status']],
    [['إعلان مواعيد الصيف على الباب والموقع', 'Post the summer hours on the door and the site'], ['فريق الاستقبال', 'Front desk'], ['الخميس', 'Thursday'], ['بدأ', 'Started']],
    [['ثلاثة عروض لأثاث الركن', 'Three offers for the furniture'], ['منسّق البرامج', 'Programme coordinator'], ['بعد أسبوع', 'In a week'], ['لم يبدأ', 'Not started']],
    [['جدول الورش حتى سبتمبر', 'Workshop plan until September'], ['المديرة', 'Director'], ['بعد أسبوعين', 'In two weeks'], ['لم يبدأ', 'Not started']],
  ], { fill: '#ffec99', rowH: 50, fontSize: 18 });

  b.shape({ x: X, y: 1058, w: W, h: 60 }, undefined, ['الاجتماع القادم: أول ثلاثاء من الشهر المقبل، ونبدأ بمراجعة هذه المهام', 'Next meeting: first Tuesday of next month, starting with a look at these tasks'], { fill: '#e7f5ff', fillStyle: 'solid', stroke: '#1971c2', strokeStyle: 'dashed', fontSize: 25 });
  return b.scene();
}
