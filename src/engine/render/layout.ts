import { center } from '../geometry';
import { headWeight, textDir } from '../text';
import { bi, INK, MUTED, pick } from '../theme';
import type {
  Badge, Bi, Box, El, FontKey, Lang, NoteEl, ShapeEl, ShapeKind, StatusKey, TableEl, TextEl, TimelineEl,
} from '../types';
import { anchorOf, fitted, half, makeBlock, sameTarget, stack, type TextBlock, type TextTarget } from './blocks';

/** Where the texts of every kind of element go, and how big it has to be to hold them. */

const DETAIL = '#343a40';
const FRAME_LABEL = 25;
/** Detail lines compared with the heading above them. */
const BODY = 0.75;
const LINE_LABEL_WIDTH = 250;

/* ------------------------------------------------------------ boxes, notes */

/** The part of a shape that text may use, as fractions of the box: x, y, w, h. */
const TEXT_AREA: Record<ShapeKind, [number, number, number, number]> = {
  rect: [0, 0, 1, 1],
  round: [0, 0, 1, 1],
  ellipse: [0.13, 0.13, 0.74, 0.74],
  diamond: [0.2, 0.2, 0.6, 0.6],
  triangle: [0.25, 0.42, 0.5, 0.56],
  parallelogram: [0.15, 0, 0.7, 1],
  hexagon: [0.1, 0, 0.8, 1],
  cylinder: [0, 0.24, 1, 0.68],
  document: [0, 0, 1, 0.86],
  cloud: [0.12, 0.14, 0.76, 0.72],
  star: [0.27, 0.36, 0.46, 0.4],
  heart: [0.17, 0.18, 0.66, 0.48],
  speech: [0, 0, 1, 0.8],
};

const padding = (w: number) => Math.min(20, Math.max(6, w * 0.08));

function shapeArea(el: Pick<ShapeEl, 'kind' | 'x' | 'y' | 'w' | 'h'>): Box {
  const [fx, fy, fw, fh] = TEXT_AREA[el.kind];
  // Slanted sides already keep the text away from the edge.
  const px = padding(el.w) * (fx > 0.05 ? 0.3 : 1);
  const py = Math.min(16, el.h * 0.12) * (fy > 0.05 || el.kind === 'hexagon' ? 0.4 : 1);
  return { x: el.x + el.w * fx + px, y: el.y + el.h * fy + py, w: el.w * fw - px * 2, h: el.h * fh - py * 2 };
}

interface Texts {
  blocks: TextBlock[];
  height: number;
}

/** Heading and detail line. `keep` is the field being edited, which exists even while empty. */
function headAndBody(el: ShapeEl | NoteEl, lang: Lang, x: number, w: number, k: number, keep?: TextTarget): Texts {
  const title = pick(el.title, lang);
  const body = pick(el.body, lang);
  // One side for both, so a Latin heading over Arabic text does not jump to the other edge.
  const anchor = anchorOf(el.align, textDir(`${title}\n${body}`, lang));
  const base = { x, w, font: el.font, lang, anchor };
  const blocks: TextBlock[] = [];
  if (title || keep?.field === 'title') {
    blocks.push(makeBlock({ ...base, field: 'title', text: title, size: half(el.fontSize * k), role: 'head', weight: headWeight(el.font) }));
  }
  if (body || keep?.field === 'body') {
    blocks.push(makeBlock({ ...base, field: 'body', text: body, size: half(el.fontSize * BODY * k), role: 'body', color: DETAIL }));
  }
  const gap = el.fontSize * 0.32 * k;
  return { blocks, height: stack(blocks, gap) };
}

const shift = (blocks: TextBlock[], by: number) => blocks.forEach((b) => (b.box.y += by));

function shapeBlocks(el: ShapeEl, lang: Lang, keep?: TextTarget): TextBlock[] {
  const area = shapeArea(el);
  const { blocks, height } = fitted(area.h, (k) => headAndBody(el, lang, area.x, area.w, k, keep));
  shift(blocks, center(area).y - height / 2);
  return blocks;
}

const NOTE_TAG = 26;
const notePad = (el: NoteEl) => Math.min(20, Math.max(8, el.w * 0.08));

function noteTexts(el: NoteEl, lang: Lang, k: number, keep?: TextTarget): Texts {
  const pad = notePad(el);
  const t = headAndBody(el, lang, el.x + pad, el.w - pad * 2, k, keep);
  if (!el.tag && keep?.field !== 'tag') return t;
  const dir = textDir(`${pick(el.title, lang)}\n${pick(el.body, lang)}`, lang);
  const tag = makeBlock({
    field: 'tag', text: el.tag, x: el.x + pad, w: el.w - pad * 2, font: 'mono', size: 13, role: 'body', lang, anchor: anchorOf(el.align, dir), color: MUTED,
  });
  return { blocks: [...t.blocks, tag], height: t.height + NOTE_TAG + (tag.layout.lines.length - 1) * tag.layout.lineH };
}

function noteBlocks(el: NoteEl, lang: Lang, keep?: TextTarget): TextBlock[] {
  const pad = notePad(el);
  const { blocks, height } = fitted(el.h - pad * 1.7, (k) => noteTexts(el, lang, k, keep));
  const text = blocks.filter((b) => b.field !== 'tag');
  const tag = blocks.find((b) => b.field === 'tag');
  // Centred notes sit in the middle like the boxes around them; others read from the top.
  const top = el.align === 'center' ? el.y + Math.max(pad, (el.h - height) / 2) : el.y + pad;
  shift(text, top);
  if (tag) tag.box.y = el.align === 'center' ? top + height - tag.box.h : el.y + el.h - pad * 0.7 - tag.box.h;
  return blocks;
}

const BADGE_H = 26;

/** The small tag on the edge of a box: its paper, and the text on it. */
export function badgeBlock(el: ShapeEl, badge: Badge, names: Record<StatusKey, Bi>, lang: Lang): { box: Box; block: TextBlock } {
  const text = pick(badge.text, lang) || pick(names[badge.status], lang);
  const block = makeBlock({ field: 'badge', text, x: 0, w: 0, font: 'hand', size: 14, role: 'body', lang, anchor: 'center', wrap: false });
  const w = block.layout.w + 26;
  // "End" is the left side of an Arabic board.
  const right = (badge.pos === 'te') === (lang === 'en');
  const x = right ? el.x + el.w - w - 10 : el.x + 10;
  const y = (badge.pos === 'te' ? el.y : el.y + el.h) - BADGE_H / 2;
  block.box = { x, y: y + (BADGE_H - block.layout.h) / 2, w, h: block.layout.h };
  return { box: { x, y, w, h: BADGE_H }, block };
}

/* -------------------------------------------------------------- plain text */

export const UNDERLINE_ROOM = 0.3;

/** How far the deepest letters hang out of their line, in ems. Measured on the real glyphs. */
const TAIL: Record<FontKey, number> = { hand: 0.12, naskh: 0.19, pen: 0.07, sans: 0.02, mono: 0 };

function textBlocks(el: TextEl, lang: Lang): TextBlock[] {
  const text = pick(el.text, lang);
  const block = makeBlock({
    field: 'text', text, x: el.x, w: el.w, font: el.font, size: el.fontSize, role: 'head', lang, wrap: !el.autoWidth,
    weight: el.underline ? headWeight(el.font) : 400, anchor: anchorOf(el.align, textDir(text, lang)), color: el.stroke,
  });
  block.box.y = el.y;
  return [block];
}

/* ------------------------------------------------------------------- table */

const CELL_X = 10;
const CELL_Y = 9;

/** Left edge of every column. Column 0 is on the side where reading starts. */
export function columnEdges(el: TableEl, lang: Lang): number[] {
  let at = lang === 'ar' ? el.x + el.cols.reduce((a, b) => a + b, 0) : el.x;
  return el.cols.map((w) => {
    if (lang === 'ar') return (at -= w);
    at += w;
    return at - w;
  });
}

function cellBlock(el: TableEl, lang: Lang, row: number, col: number, x: number, k = 1): TextBlock {
  const head = el.header && row === 0;
  // The calligraphic heading face looks smaller than the plain one at the same size.
  const size = half(el.fontSize * k * (head && el.font === 'hand' ? 1.18 : 1));
  return makeBlock({
    field: 'cell', item: `${row},${col}`, text: pick(el.cells[row]?.[col] ?? bi(), lang), x: x + CELL_X, w: el.cols[col] - CELL_X * 2,
    font: el.font, size, role: head ? 'head' : 'body', weight: head ? headWeight(el.font) : 400, lang,
    anchor: head ? 'center' : anchorOf('start', lang === 'ar' ? 'rtl' : 'ltr'), color: head ? INK : DETAIL,
  });
}

function tableBlocks(el: TableEl, lang: Lang, keep?: TextTarget): TextBlock[] {
  const xs = columnEdges(el, lang);
  let y = el.y;
  return el.rows.flatMap((h, row) => {
    const top = y;
    y += h;
    return el.cols.flatMap((_, col) => {
      const b = fitted(h - CELL_Y, (k) => {
        const block = cellBlock(el, lang, row, col, xs[col], k);
        return { block, height: block.box.h };
      }).block;
      b.box.y = top + (h - b.box.h) / 2;
      return b.text || sameTarget(b, keep) ? [b] : [];
    });
  });
}

/** Height every row needs for its text at the current column widths. */
export function rowHeights(el: TableEl, lang: Lang): number[] {
  return el.rows.map((_, row) => Math.max(...el.cols.map((__, col) => cellBlock(el, lang, row, col, 0).box.h)) + CELL_Y * 2);
}

/* ---------------------------------------------------------------- timeline */

const HEAD = 22;
const PAD = 24;

interface TimelineLayout {
  blocks: TextBlock[];
  /** Height of the axis and the centre of every milestone on it. */
  lineY: number;
  xs: number[];
  height: number;
}

export function layoutTimeline(el: TimelineEl, lang: Lang, keep?: TextTarget): TimelineLayout {
  const rtl = lang === 'ar';
  const slot = (el.w - PAD * 2) / Math.max(1, el.items.length);
  const xs = el.items.map((_, i) => {
    const at = PAD + slot * (i + 0.5);
    return el.x + (rtl ? el.w - at : at);
  });
  const blocks: TextBlock[] = [];
  const title = pick(el.title, lang);
  let top = el.y + 14;
  if (title || (keep?.field === 'title' && !keep.item)) {
    const b = makeBlock({
      field: 'title', text: title, x: el.x + 20, w: el.w - 40, font: 'hand', size: FRAME_LABEL, role: 'head', lang, anchor: anchorOf('start', rtl ? 'rtl' : 'ltr'), color: MUTED,
    });
    b.box.y = el.y + 8;
    top = b.box.y + b.box.h + 10;
    blocks.push(b);
  }
  const column = (field: 'title' | 'body', i: number) =>
    makeBlock({
      field, item: el.items[i].id, text: pick(el.items[i][field], lang), x: xs[i] - slot / 2 + 8, w: slot - 16, font: 'hand', lang, anchor: 'center',
      size: field === 'title' ? HEAD : 16, role: field === 'title' ? 'head' : 'body', color: field === 'title' ? INK : DETAIL,
    });
  const heads = el.items.map((_, i) => column('title', i));
  const bodies = el.items.map((_, i) => column('body', i));
  const headH = Math.max(0, ...heads.map((b) => b.box.h));
  const bodyH = Math.max(0, ...bodies.map((b) => b.box.h));
  const height = top - el.y + headH + 50 + bodyH + 16;
  // Room left over goes above and below the axis, never into the texts.
  const lineY = top + headH + 22 + Math.max(0, (el.h - height) / 2);
  heads.forEach((b) => (b.box.y = lineY - 22 - b.box.h));
  bodies.forEach((b) => (b.box.y = lineY + 28));
  blocks.push(...[...heads, ...bodies].filter((b) => b.text || sameTarget(b, keep)));
  return { blocks, lineY, xs, height };
}

/* ------------------------------------------------------------ everything */

/** Label of a line, centred on a point of its route. */
export function labelBlock(text: string, at: { x: number; y: number }, size: number, lang: Lang, color: string): TextBlock {
  const b = makeBlock({
    field: 'label', text, x: at.x - LINE_LABEL_WIDTH / 2, w: LINE_LABEL_WIDTH, font: 'hand', size, role: 'body', lang, anchor: 'center', color,
  });
  b.box.y = at.y - b.box.h / 2;
  return b;
}

/** Texts of any element except lines, whose label needs the route. */
export function blocksOf(el: El, lang: Lang, keep?: TextTarget): TextBlock[] {
  switch (el.type) {
    case 'shape':
      return shapeBlocks(el, lang, keep);
    case 'note':
      return noteBlocks(el, lang, keep);
    case 'text':
      return textBlocks(el, lang);
    case 'table':
      return tableBlocks(el, lang, keep);
    case 'timeline':
      return layoutTimeline(el, lang, keep).blocks;
    case 'frame': {
      const text = pick(el.title, lang);
      if (!text && keep?.field !== 'title') return [];
      const b = makeBlock({
        field: 'title', text, x: el.x + 20, w: el.w - 40, font: 'hand', size: FRAME_LABEL, role: 'head', lang, wrap: false,
        anchor: anchorOf('start', lang === 'ar' ? 'rtl' : 'ltr'), color: MUTED,
      });
      b.box.y = el.y + 8;
      return [b];
    }
    default:
      return [];
  }
}

/* ------------------------------------------------------------------- sizes */

/** Smallest box that holds the element's text: w at least, h for its current width. */
export function textSize(el: El, lang: Lang): { w: number; h: number } | null {
  switch (el.type) {
    case 'shape': {
      if (!pick(el.title, lang) && !pick(el.body, lang)) return { w: 0, h: 0 };
      const [, , fw, fh] = TEXT_AREA[el.kind];
      const w = Math.ceil((el.fontSize * 2) / fw + 12);
      const area = shapeArea({ ...el, w: Math.max(el.w, w) });
      const { height } = headAndBody(el, lang, area.x, area.w, 1);
      return { w, h: Math.ceil((height + 2 * Math.min(16, 6 + height * 0.2)) / fh) };
    }
    case 'note': {
      const w = Math.ceil(el.fontSize * 2 + 16);
      const wide = { ...el, w: Math.max(el.w, w) };
      return { w, h: Math.ceil(noteTexts(wide, lang, 1).height + notePad(wide) * 1.8) };
    }
    case 'text': {
      const { layout, size } = textBlocks(el, lang)[0];
      return {
        w: el.autoWidth ? Math.ceil(Math.max(layout.w, size * 0.4)) : size,
        h: Math.ceil(layout.h + size * (el.underline ? UNDERLINE_ROOM : TAIL[el.font])),
      };
    }
    case 'table':
      return { w: el.cols.length * (el.fontSize * 2 + CELL_X * 2), h: rowHeights(el, lang).reduce((sum, need, i) => sum + Math.max(need, el.rows[i]), 0) };
    case 'timeline':
      return { w: PAD * 2 + Math.max(1, el.items.length) * 90, h: Math.ceil(layoutTimeline(el, lang).height) };
    default:
      return null;
  }
}

