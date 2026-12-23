import { bi, FILLS, INK, STROKES } from '@/engine/theme';
import type { Bi, El, Pt, ShapeKind } from '@/engine/types';
import { centredOn, grouped, pen, shape, stacked, text } from '../shared/make';

/** Rubber stamps: ordinary grouped elements, so they can be moved, recoloured and exported. */

export type StampId =
  | 'approved' | 'urgent' | 'review' | 'well-done' | 'agreed' | 'rejected' | 'draft' | 'confidential'
  | 'star' | 'heart' | 'check' | 'cross' | 'question' | 'exclamation';

interface Word {
  id: StampId;
  name: Bi;
  color: string;
  ring: Extract<ShapeKind, 'rect' | 'round' | 'ellipse'>;
}

const [, RED, ORANGE, GREEN, BLUE, VIOLET, , GREY] = STROKES;

export const WORDS: readonly Word[] = [
  { id: 'approved', name: bi('معتمد', 'Approved'), color: GREEN, ring: 'round' },
  { id: 'urgent', name: bi('عاجل', 'Urgent'), color: RED, ring: 'rect' },
  { id: 'review', name: bi('راجع', 'Review'), color: BLUE, ring: 'round' },
  { id: 'well-done', name: bi('أحسنت', 'Well done'), color: GREEN, ring: 'ellipse' },
  { id: 'agreed', name: bi('موافق', 'Agreed'), color: BLUE, ring: 'ellipse' },
  { id: 'rejected', name: bi('مرفوض', 'Rejected'), color: RED, ring: 'round' },
  { id: 'draft', name: bi('مسودة', 'Draft'), color: GREY, ring: 'rect' },
  { id: 'confidential', name: bi('سري', 'Confidential'), color: VIOLET, ring: 'rect' },
];

export const MARKS: readonly { id: StampId; name: Bi; color: string }[] = [
  { id: 'star', name: bi('نجمة', 'Star'), color: ORANGE },
  { id: 'heart', name: bi('قلب', 'Heart'), color: RED },
  { id: 'check', name: bi('علامة صح', 'Check mark'), color: GREEN },
  { id: 'cross', name: bi('علامة خطأ', 'Cross'), color: RED },
  { id: 'question', name: bi('علامة استفهام', 'Question mark'), color: BLUE },
  { id: 'exclamation', name: bi('علامة تنبيه', 'Exclamation mark'), color: ORANGE },
];

/** The pastel that belongs to an ink colour. */
const pastel = (color: string) => FILLS[Math.max(0, STROKES.indexOf(color))] ?? FILLS[0];

const TILT = -0.11;
const ORIGIN: Pt = { x: 0, y: 0 };

function wordStamp({ name, ring }: Word, color: string): El[] {
  const words = text(ORIGIN, name, { fontSize: 46, stroke: color, angle: TILT });
  // An ellipse needs more room, because its corners are missing.
  const round = ring === 'ellipse' ? 1.3 : 1;
  const w = words.w * round + 60;
  const h = words.h * round + 22;
  const ringAt = (inset: number, strokeWidth: number) =>
    shape(
      { x: inset - w / 2, y: inset - h / 2, w: w - inset * 2, h: h - inset * 2 },
      { kind: ring, stroke: color, strokeWidth, roughness: 1.3, angle: TILT },
    );
  return [ringAt(0, 3.4), ringAt(8, 1.5), words];
}

/** Points along a hand movement: the pen lands lightly, presses, and lifts again. */
function movement(corners: [number, number][]): number[] {
  const steps = 7;
  const track = corners.flatMap(([x, y], i) => {
    const next = corners[i + 1];
    if (!next) return [[x, y]];
    return Array.from({ length: steps }, (_, k) => [x + ((next[0] - x) * k) / steps, y + ((next[1] - y) * k) / steps]);
  });
  return track.flatMap(([x, y], i) => [x, y, 0.45 + 0.4 * Math.sin((Math.PI * (i + 1)) / (track.length + 1))]);
}

function mark(id: StampId, color: string): El[] {
  const square = { x: -46, y: -46, w: 92, h: 92 };
  const fill = { stroke: color, fill: pastel(color), fillStyle: 'hachure', strokeWidth: 2.4 } as const;
  const ink = { stroke: color, strokeWidth: 8 };
  switch (id) {
    case 'star':
      return [shape(square, { kind: 'star', ...fill })];
    case 'heart':
      return [shape(square, { kind: 'heart', ...fill })];
    case 'check':
      return [pen(ORIGIN, movement([[0, 40], [10, 50], [26, 70], [52, 28], [84, 0]]), ink)];
    case 'cross':
      return [pen(ORIGIN, movement([[2, 0], [36, 34], [72, 70]]), ink), pen(ORIGIN, movement([[70, 2], [34, 38], [0, 72]]), ink)];
    case 'question':
      return [
        shape(square, { kind: 'ellipse', stroke: color, strokeWidth: 2.4 }),
        // A text, not a drawing: the sign turns round with the language of the board.
        text(ORIGIN, bi('؟', '?'), { fontSize: 58, stroke: color }),
      ];
    default:
      return [shape({ x: -52, y: -56, w: 104, h: 92 }, { kind: 'triangle', ...fill }), text({ x: 0, y: 4 }, bi('!', '!'), { fontSize: 50, stroke: color })];
  }
}

/** Elements of a stamp with its middle at `at`. Without a colour it keeps its own. */
export function makeStamp(id: StampId, color: string | null, at: Pt): El[] {
  const word = WORDS.find((w) => w.id === id);
  const own = word?.color ?? MARKS.find((m) => m.id === id)?.color ?? INK;
  const els = word ? wordStamp(word, color ?? own) : mark(id, color ?? own);
  return stacked(centredOn(els.length > 1 ? grouped(els) : els, at));
}
