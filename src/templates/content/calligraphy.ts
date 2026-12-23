import { layoutText } from '@/engine/text';
import type { FontKey, Scene } from '@/engine/types';
import { Board, type Words } from '../kit';

/** Practice sheet on the handwriting paper: every row has a baseline, a line for teeth and one for alif. */

const ROW = 96;
const BASE = 48;
const X = 60;
const INK = '#1e1e1e';
const TRACE = '#ced4da';

/** Free text whose letters stand on the baseline of a row. */
function onLine(b: Board, x: number, row: number, text: string, o: { font?: FontKey; size: number; stroke?: string }) {
  const { font = 'hand', size, stroke = INK } = o;
  const { ascent } = layoutText(text, { font, size, lang: 'ar' });
  return b.text(x, row * ROW + BASE - ascent, [text, text], { font, fontSize: size, stroke });
}

/** Points of a straight stroke of the reed pen. */
const stroke = (x1: number, y1: number, x2: number, y2: number) =>
  Array.from({ length: 13 }, (_, i) => i / 12).flatMap((t) => [x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, 0.5]);

export function build(): Scene {
  const b = new Board('calligraphy', ['كرّاسة الخط العربي', 'Arabic calligraphy practice'], 'script');
  b.heading(X, -190, ['كرّاسة الخط العربي', 'Arabic calligraphy practice'], ['اختر القلم القصبي، تتبّع الحروف الرمادية، ثم اكتب السطر الفارغ وحدك', 'Pick the reed pen, trace the grey letters, then write the empty line by yourself']);

  // The dot is the unit of measure: a tap with the nib.
  const tip = (x: number, y: number, title: Words, body: Words) => b.note({ x, y, w: 420, h: 132 }, title, body, { fill: '#ffec99', stroke: '#f08c00', fontSize: 24 });
  tip(X + 1080, -196, ['النقطة هي المقياس', 'The dot is the measure'], ['في خط الرقعة ارتفاع الألف نحو ثلاث نقاط بالقلم نفسه', 'In Ruqʿah an alif is about three dots high, made with the same pen']);

  const row = (at: number, text: string, size: number, copies: number, pitch: number) => {
    for (let i = 0; i < copies; i++) onLine(b, X + 20 + i * pitch, at, text, { size, stroke: i ? TRACE : INK });
  };
  row(0, 'ا   ب   ج   د   ر   س', 84, 2, 740);
  row(2, 'ص   ط   ع   ف   ق   ك', 84, 2, 740);
  row(4, 'ل   م   ن   هـ   و   ي', 84, 2, 740);
  row(6, 'العلم نور', 92, 4, 370);
  row(8, 'خير جليس في الأنام كتاب', 88, 2, 740);
  row(10, 'من جدّ وجد، ومن زرع حصد', 80, 2, 740);

  const y = 12 * ROW + BASE;
  for (let i = 0; i < 3; i++) b.pen(X + 60, y - 44 + i * 17, [6, 6, 0.5], { mode: 'reed', strokeWidth: 5 });
  for (let i = 0; i < 5; i++) b.pen(X + 120 + i * 60, y - 48, stroke(3, 0, 0, 47), { mode: 'reed', strokeWidth: 5, stroke: i ? TRACE : INK });
  for (let i = 0; i < 4; i++) b.pen(X + 520 + i * 230, y - 12, [...stroke(150, 0, 140, 9), ...stroke(130, 11, 20, 11), ...stroke(10, 9, 0, 0)], { mode: 'reed', strokeWidth: 5, stroke: i ? TRACE : INK });
  b.text(X + 20, 14 * ROW + BASE - 26, ['دورك الآن', 'Your turn'], { font: 'sans', fontSize: 19, stroke: '#868e96' });
  return b.scene();
}
