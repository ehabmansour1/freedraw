import { bi, INK } from '@/engine/theme';
import type { Base, Box, El, ElType, Style } from '@/engine/types';
import { newId, newSeed, type Brush, type Editor } from '../store';

type Of<T extends ElType> = Extract<El, { type: T }>;

/** A sticky note is yellow until somebody picks another colour. */
const NOTE_PAPER = '#ffec99';
const LABEL_SIZE = 18;
const TABLE_SIZE = 18;
const DEFAULT_CELLS = 3;

const styleOf = (b: Brush): Style => ({
  stroke: b.stroke, fill: b.fill, fillStyle: b.fillStyle, strokeWidth: b.strokeWidth, strokeStyle: b.strokeStyle, roughness: b.roughness, opacity: b.opacity,
});

/**
 * A new element that looks like the current brush. It is not on the board yet:
 * pass it to put(). Coordinates are those of the board as it is seen.
 */
export function makeEl<T extends ElType>(editor: Editor, type: T, box: Box, extra: Partial<Of<T>> = {}): Of<T> {
  const s = editor.getState();
  const b = s.brush;
  const base: Base = {
    ...styleOf(b), ...box, id: newId(), angle: 0, seed: newSeed(), groups: [], frame: null, locked: false, link: null, z: s.topZ()[0],
    version: 0, nonce: 0, updated: 0, deleted: false,
  };
  const font = { font: b.font, fontSize: b.fontSize, align: b.align };
  const blank = (): El => {
    switch (type as ElType) {
      case 'shape':
        return { ...base, ...font, type: 'shape', kind: b.shape, title: bi(), body: bi(), status: null, badge: null };
      case 'note': {
        const paper = b.fillStyle === 'none' ? { fill: NOTE_PAPER, fillStyle: 'solid' as const } : {};
        return { ...base, ...paper, ...font, type: 'note', title: bi(), body: bi(), tag: '', status: null };
      }
      case 'text':
        // The brush centres by default, which is meant for boxes. Free text starts where it was clicked.
        return { ...base, ...font, align: b.align === 'end' ? 'end' : 'start', type: 'text', text: bi(), autoWidth: true, underline: false };
      case 'pen':
        return { ...base, stroke: b.penColor, strokeWidth: b.penWidth, strokeStyle: 'solid', type: 'pen', mode: b.penMode, pts: [0, 0, 0.5] };
      case 'line':
        return {
          ...base, type: 'line', pts: [0, 0, box.w, box.h], kind: b.lineKind, routing: b.routing, bend: 0, startHead: b.startHead, endHead: b.endHead,
          start: null, end: null, label: bi(), labelAt: 0.5, fontSize: LABEL_SIZE,
        };
      case 'frame':
        return { ...base, stroke: INK, fillStyle: 'none', strokeStyle: 'solid', type: 'frame', title: bi() };
      case 'image':
        return { ...base, type: 'image', fileId: '', alt: bi() };
      case 'legend':
        return { ...base, type: 'legend' };
      case 'timeline':
        return { ...base, type: 'timeline', title: bi(), items: [] };
      case 'table': {
        const n = DEFAULT_CELLS;
        return {
          ...base, type: 'table', cells: Array.from({ length: n }, () => Array.from({ length: n }, () => bi())), cols: Array(n).fill(box.w / n),
          rows: Array(n).fill(box.h / n), header: true, font: b.font, fontSize: TABLE_SIZE,
        };
      }
    }
  };
  return { ...blank(), ...extra } as Of<T>;
}
