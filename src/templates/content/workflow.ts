import { bi, INK, STATUS } from '@/engine/theme';
import type { El, Scene, ShapeEl, StatusKey } from '@/engine/types';
import { Board, type Words } from '../kit';

/** How a book gets from an idea to its readers: three lanes, a status board and a timeline. */

const STEP = 420;
const BOX = 312;
const LEFT = 84;
const WIDTH = 2076;
const col = (i: number) => LEFT + i * STEP;

type Card = [title: Words, body: Words, tag: string];

const CARDS: [status: StatusKey, head: Words, cards: Card[]][] = [
  ['done', ['انتهينا منه', 'Behind us'], [
    [['مخطوطة الرواية', 'The manuscript'], ['اثنا عشر فصلًا، قرأها ثلاثة قرّاء تجريبيين.', 'Twelve chapters, read by three test readers.'], '312 p'],
    [['عنوان الكتاب', 'The title'], ['«ما قاله البحر»، بعد تصويت بين أربعة عناوين.', '“What the sea said”, picked from four in a vote.'], 'v4'],
  ]],
  ['ready', ['جاهز للمطبعة', 'Ready to print'], [
    [['غلاف النسخة الورقية', 'Cover of the paperback'], ['لونان فقط، والعنوان بخط اليد.', 'Two colours only, with a hand-lettered title.'], 'A5'],
    [['صفحة الإهداء', 'The dedication'], ['سطر واحد في منتصف الصفحة.', 'A single line in the middle of the page.'], 'p. 5'],
  ]],
  ['progress', ['على الطاولة', 'On the desk'], [
    [['التدقيق اللغوي', 'Proofreading'], ['وصلنا إلى الفصل التاسع.', 'We have reached chapter nine.'], '9 / 12'],
    [['رسوم الفصول', 'Chapter drawings'], ['رسمة صغيرة بالحبر في رأس كل فصل.', 'A small ink drawing at the top of each chapter.'], '7 / 12'],
  ]],
  ['blocked', ['ينتظر غيرنا', 'Waiting on others'], [
    [['رقم الإيداع', 'The catalogue number'], ['يصدر من المكتبة الوطنية خلال عشرة أيام.', 'The national library issues it within ten days.'], 'ISBN'],
    [['كلمة الناقد', 'The critic’s words'], ['فقرة قصيرة للغلاف الخلفي.', 'A short paragraph for the back cover.'], '80 w'],
  ]],
];

export function build(): Scene {
  const b = new Board('workflow', ['رحلة كتاب', 'The journey of a book']);
  const step = (i: number, y: number, status: StatusKey, title: Words, body: Words, badge: ShapeEl['badge'] = null) =>
    b.shape({ x: col(i), y, w: BOX, h: 122 }, title, body, { status, badge });
  const reminder = (i: number, y: number, title: Words, body: Words) =>
    b.note({ x: col(i), y: y - 4, w: BOX, h: 130 }, title, body, { status: 'rule', align: 'center', fontSize: 22 });

  b.heading(56, 40, ['رحلة كتاب', 'The journey of a book'], ['من فكرة في دفتر إلى نسخة بين يدي قارئ', 'From a line in a notebook to a copy in a reader’s hands']);
  b.legend({ x: 1100, y: 44, w: 1050, h: 120 });

  const s: Record<string, El> = {};
  b.lane({ x: 40, y: 206, w: WIDTH + 40, h: 272 }, ['الكاتبة', 'The author'], () => {
    s.idea = step(0, 296, 'done', ['فكرة في دفتر', 'An idea in a notebook'], ['صفحة واحدة تكفي للبداية', 'one page is enough to begin']);
    s.draft = step(1, 296, 'done', ['المسوّدة الأولى', 'The first draft'], ['تُكتب كاملة قبل أي تنقيح', 'written to the end before any polishing']);
    s.rewrite = step(2, 296, 'done', ['إعادة الكتابة', 'Rewriting'], ['مع ملاحظات القرّاء التجريبيين', 'with the notes of the test readers']);
    s.final = step(3, 296, 'ready', ['النص النهائي', 'The final text'], ['لا يتغيّر بعده إلا الأخطاء', 'after this only mistakes are changed']);
    reminder(4, 296, ['اقرئي بصوت عالٍ', 'Read it out loud'], ['الأذن تلتقط ما تفوّته العين', 'the ear catches what the eye lets pass']);
  });

  s.band = b.shape({ x: 60, y: 504, w: WIDTH, h: 46 }, undefined, [
    'ملف واحد يراه الجميع: الفصول · الرسوم · الغلاف · المواعيد',
    'One file that everybody sees: chapters · drawings · cover · dates',
  ], { fill: '#e7f5ff', fillStyle: 'solid', stroke: '#1971c2', strokeStyle: 'dashed', strokeWidth: 1.4, fontSize: 23, align: 'start', roughness: 1 });

  b.lane({ x: 40, y: 576, w: WIDTH + 40, h: 560 }, ['دار النشر', 'The publisher'], () => {
    s.read = step(0, 672, 'done', ['لجنة القراءة', 'The reading panel'], ['قارئان لا يعرف أحدهما رأي الآخر', 'two readers who do not see each other’s view']);
    s.edit = step(1, 672, 'done', ['التحرير', 'Editing'], ['البناء أولًا، ثم الجملة', 'structure first, sentences second'], { status: 'ready', pos: 'te', text: bi('مع محرّرة ثانية', 'with a second editor') });
    s.proof = step(2, 672, 'progress', ['التدقيق اللغوي', 'Proofreading'], ['الهمزات وعلامات الترقيم', 'spelling and punctuation']);
    s.layout = step(3, 672, 'progress', ['تنسيق الصفحات', 'Page layout'], ['خط مريح وهوامش واسعة', 'a calm typeface and wide margins']);
    s.cover = step(4, 672, 'ready', ['تصميم الغلاف', 'Cover design'], ['ثلاثة اقتراحات بالحبر', 'three proposals in ink']);
    s.check = b.shape({ x: col(2) + 26, y: 924, w: 260, h: 172 }, ['هل بقيت أخطاء؟', 'Any mistakes left?'], undefined, { kind: 'diamond', status: 'rule' });
    s.number = step(3, 948, 'blocked', ['رقم الإيداع', 'The catalogue number'], ['بانتظار المكتبة الوطنية', 'waiting for the national library']);
    s.sample = step(4, 948, 'plain', ['نسخة تجريبية', 'A test copy'], ['نقلّبها كما يفعل القارئ', 'we leaf through it as a reader would'], { status: 'progress', pos: 'bs', text: bi('الخميس القادم', 'next Thursday') });
    reminder(0, 948, ['لا نطبع يوم التسليم', 'Never print on deadline day'], ['نترك يومًا كاملًا لقراءة أخيرة', 'we keep a full day for one last read']);
  });

  b.lane({ x: 40, y: 1162, w: WIDTH + 40, h: 236 }, ['إلى القارئ', 'To the reader'], () => {
    s.print = b.shape({ x: col(3), y: 1238, w: STEP + BOX, h: 112 }, ['الطباعة والتجليد', 'Printing and binding'], ['ألفا نسخة على ورق كريمي، وتجليد بالخيط', 'two thousand copies on cream paper, sewn by thread'], { status: 'plain' });
    s.shops = step(2, 1232, 'plain', ['المكتبات', 'Bookshops'], ['في الواجهة خلال الأسبوع الأول', 'in the window during the first week']);
    s.fair = step(1, 1232, 'plain', ['معرض الكتاب', 'The book fair'], ['توقيع وقراءة لفصل واحد', 'a signing, and one chapter read aloud']);
    s.club = b.shape({ x: col(0), y: 1226, w: BOX, h: 134 }, ['نادي القراءة', 'The reading club'], ['أول رأي من قارئ لا نعرفه', 'the first opinion from a stranger'], { kind: 'cloud', fill: '#eebefa', fillStyle: 'hachure', stroke: '#9c36b5' });
  });

  b.link(s.idea, s.draft);
  b.link(s.draft, s.rewrite);
  b.link(s.rewrite, s.final);
  b.link(s.rewrite, s.draft, 'return', { from: [0.3, 1], to: [0.7, 1], bend: -34, label: ['فصل ناقص', 'a missing chapter'] });
  for (const [el, fx] of [[s.cover, 0.5], [s.layout, 0.5]] as const) {
    b.link(el, s.band, 'sync', { from: [fx, 0], to: [(el.x + el.w * fx - 60) / WIDTH, 1], strokeWidth: 1.6 });
  }
  b.link(s.final, s.read, 'flow', { from: [0.2, 1], to: [0.6, 0], routing: 'curve', bend: 26, label: ['تُرسل للدار', 'sent in'], labelAt: 0.72 });
  b.link(s.read, s.edit);
  b.link(s.edit, s.proof);
  b.link(s.proof, s.layout);
  b.link(s.layout, s.cover);
  b.link(s.proof, s.check, 'flow');
  b.link(s.check, s.edit, 'return', { from: [0, 0.5], to: [0.5, 1], bend: -40, label: ['نعم، نعيد القراءة', 'yes, read again'] });
  b.link(s.check, s.number, 'flow', { label: ['لا', 'no'] });
  b.link(s.number, s.sample);
  b.link(s.sample, s.cover, 'resubmit', { from: [0.5, 0], to: [0.5, 1], label: ['تصحيح اللون', 'colour fixed'] });
  b.link(s.sample, s.print, 'flow', { from: [0.7, 1], to: [0.87, 0] });
  b.link(s.print, s.shops);
  b.link(s.shops, s.fair);
  b.link(s.fair, s.club);

  const bottom = statusBoard(b, 1424);
  b.lane({ x: 40, y: bottom + 26, w: WIDTH + 40, h: 250 }, ['المواعيد', 'Dates'], () => {
    b.timeline({ x: 70, y: bottom + 62, w: WIDTH - 20, h: 200 }, ['', ''], [
      [['مارس', 'March'], ['تسليم المخطوطة', 'manuscript handed in'], 'done'],
      [['مايو', 'May'], ['نهاية التحرير', 'editing finished'], 'done'],
      [['يوليو', 'July'], ['الغلاف والتنسيق', 'cover and layout'], 'progress'],
      [['سبتمبر', 'September'], ['رقم الإيداع', 'catalogue number'], 'blocked'],
      [['أكتوبر', 'October'], ['الطباعة', 'printing'], 'plain'],
      [['نوفمبر', 'November'], ['معرض الكتاب', 'the book fair'], 'plain'],
    ]);
  });
  b.shape({ x: 40, y: bottom + 302, w: WIDTH + 40, h: 60 }, undefined, [
    'اضغط أي خطوة لتغيّر حالتها، واسحبها لتتبعها أسهمها، واضغط English لترى الخريطة معكوسة',
    'Select a step to change its status, drag it and its arrows follow, and press العربية to see the map mirrored',
  ], { fill: STATUS.done.fill, fillStyle: 'hachure', stroke: STATUS.done.stroke, strokeWidth: 1.6, fontSize: 24, roughness: 0.6 });
  return b.scene();
}

/** Cards under a coloured heading for each status. Returns where the board ends. */
function statusBoard(b: Board, y: number): number {
  const width = 470;
  const at = (i: number) => 70 + i * 520;
  let end = y;
  const notes = CARDS.map(([status, , cards], i) => {
    let top = y + 116;
    return cards.map(([title, body, tag]) => {
      const box = { x: at(i), y: top, w: width, h: 0 };
      box.h = Board.need(new Board('probe', title).note(box, title, body, { tag }));
      top += box.h + 22;
      end = Math.max(end, top);
      return { status, tag, title, body, box };
    });
  });
  b.lane({ x: 40, y, w: WIDTH + 40, h: end - y + 10 }, ['أين نحن اليوم', 'Where we are today'], () => {
    CARDS.forEach(([status, head], i) => {
      const { stroke } = STATUS[status];
      b.text(at(i) + 4, y + 58, head, { fontSize: 23, underline: true, stroke: stroke === INK ? INK : stroke });
      notes[i].forEach((n) => b.note(n.box, n.title, n.body, { status: n.status, tag: n.tag }));
    });
  });
  return end + 10;
}
