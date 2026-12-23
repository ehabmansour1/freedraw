import { layoutText } from '@/engine/text';
import type { Scene } from '@/engine/types';
import { Board, type Words } from '../kit';

/** Distance between the lines of the lined paper; the notes are written on them. */
const LINE = 36;
/** This size gives the handwriting font a line height of exactly one paper line. */
const SIZE = LINE / 1.45;

const X = 48;
const CUES = 300;
const W = 1080;
/** Paper lines, counted from the top: end of the header, and the start of the summary. */
const HEAD = 4;
const SUMMARY = 25;

const NOTES: [cue: Words, lines: Words][] = [
  [['ما التمثيل الضوئي؟', 'What is photosynthesis?'], ['تصنع النباتات غذاءها بنفسها من الضوء والماء والهواء.\nيحدث ذلك في البلاستيدات الخضراء داخل الورقة.', 'Plants make their own food from light, water and air.\nIt happens in the chloroplasts inside the leaf.']],
  [['ماذا يدخل؟ وماذا يخرج؟', 'What goes in, what comes out?'], ['', '']],
  [['لماذا الورقة خضراء؟', 'Why are leaves green?'], ['الكلوروفيل يمتص الأحمر والأزرق ويعكس الأخضر.\nفي الخريف يتحلل، فتظهر ألوان أخرى كانت مختبئة.', 'Chlorophyll absorbs red and blue and reflects green.\nIn autumn it breaks down and hidden colours appear.']],
  [['متى يتباطأ؟', 'When does it slow down?'], ['حين يقلّ الضوء أو الماء، وفي البرد الشديد.\nلذلك تنمو النباتات أسرع في الربيع.', 'With little light or water, and in severe cold.\nThat is why plants grow faster in spring.']],
];

/** Paper lines each note takes, with an empty one after it; the diagram needs a little more. */
const ROWS = [4, 7, 4, 3];

export function build(): Scene {
  const b = new Board('cornell', ['ملاحظات كورنيل', 'Cornell notes'], 'lines');
  // Where the first baseline falls below the top of a text, so that letters stand on the paper lines.
  const { ascent } = layoutText('A', { font: 'pen', size: SIZE, lang: 'ar' });
  const write = (x: number, line: number, words: Words, o: { w?: number; stroke?: string } = {}) =>
    b.text(x, line * LINE - ascent - 2, words, { font: 'pen', fontSize: SIZE, ...o });
  const blue = { stroke: '#1971c2' };
  const red = { stroke: '#e03131', strokeWidth: 2, roughness: 0.6 };

  b.text(X, 6, ['ملاحظات كورنيل', 'Cornell notes'], { fontSize: 42 });
  write(X + 4, 3, ['المادة: الأحياء', 'Subject: Biology']);
  write(X + 370, 3, ['الدرس: التمثيل الضوئي', 'Lesson: Photosynthesis']);
  write(X + 830, 3, ['التاريخ: 12 مارس', 'Date: 12 March']);
  b.line([X, HEAD * LINE, X + W, HEAD * LINE], red);
  b.line([X + CUES, HEAD * LINE, X + CUES, SUMMARY * LINE], red);
  b.line([X, SUMMARY * LINE, X + W, SUMMARY * LINE], red);
  write(X + 4, HEAD + 1, ['أسئلة وكلمات', 'Questions, key words'], blue);
  write(X + CUES + 24, HEAD + 1, ['ملاحظات الدرس', 'Lesson notes'], blue);

  let line = HEAD + 3;
  NOTES.forEach(([cue, lines], i) => {
    write(X + 4, line, cue, { w: CUES - 24, stroke: '#c2255c' });
    if (lines[0]) write(X + CUES + 24, line, lines, { w: W - CUES - 24 });
    else formula(b, X + CUES + 24, (line - 1) * LINE + 6);
    line += ROWS[i];
  });

  write(X + 4, SUMMARY + 1, ['الخلاصة', 'Summary'], blue);
  write(X + 4, SUMMARY + 2, [
    'الضوء يحوّل الماء وثاني أكسيد الكربون إلى سكر وأكسجين. أكتب هذا الجزء بعد الدرس، من دون النظر إلى الملاحظات.',
    'Light turns water and carbon dioxide into sugar and oxygen. I write this part after the lesson, without looking at the notes.',
  ], { w: W - 8 });
  return b.scene();
}

/** What goes into the leaf and what comes out of it. */
function formula(b: Board, x: number, y: number) {
  const pill = (dx: number, dy: number, text: Words, fill: string, stroke: string) =>
    b.shape({ x: x + dx, y: y + dy, w: 200, h: 52 }, text, undefined, { kind: 'round', font: 'pen', fontSize: 20, fill, fillStyle: 'solid', stroke });
  const into = [
    pill(0, 0, ['ضوء', 'Light'], '#ffec99', '#f08c00'), pill(0, 58, ['ماء', 'Water'], '#a5d8ff', '#1971c2'), pill(0, 116, ['ثاني أكسيد الكربون', 'Carbon dioxide'], '#dee2e6', '#495057'),
  ];
  const leaf = b.shape({ x: x + 282, y: y + 26, w: 170, h: 116 }, ['الورقة', 'Leaf'], undefined, { kind: 'ellipse', font: 'pen', fontSize: 22, fill: '#b2f2bb', fillStyle: 'hachure', stroke: '#2f9e44' });
  const out = [pill(534, 26, ['سكر', 'Sugar'], '#fcc2d7', '#c2255c'), pill(534, 90, ['أكسجين', 'Oxygen'], '#d0bfff', '#6741d9')];
  for (const el of into) b.link(el, leaf, 'flow', { from: [1, 0.5] });
  for (const el of out) b.link(leaf, el, 'flow', { to: [0, 0.5] });
}
