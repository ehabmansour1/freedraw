import { shapeOutline } from '../geometry';
import { arcPoints, corners, plain, segment } from '../sketch';
import { textDir } from '../text';
import { INK, paperColor, STATUS, themed } from '../theme';
import type { Badge, Bi, Box, FillStyle, FrameEl, NoteEl, Op, Pt, ShapeEl, StatusKey, TableEl, TextEl } from '../types';
import { badgeBlock, blocksOf, columnEdges, UNDERLINE_ROOM } from './layout';
import { dashOf, fillOps, openPath, outlineOp, strokeOp, textOps, type Painter } from './paint';

/** Shapes, notes, frames, tables and plain text. */

const at = (b: Box, pts: Pt[]): Pt[] => pts.map((p) => ({ x: p.x + b.x, y: p.y + b.y }));

/** Perceived brightness of a #rrggbb colour, 0..1. */
function brightness(hex: string): number {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return 1;
  const n = parseInt(hex.slice(1), 16);
  return ((n >> 16) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114) / 255;
}

/** Text on dark paint is written in paper colour; everywhere else in ink. */
const textOn = (p: Painter, fill: string, style: FillStyle) =>
  style === 'solid' && brightness(fill) < 0.45 ? paperColor(p.theme) : undefined;

const patterned = (s: FillStyle) => s !== 'none' && s !== 'solid';

/** A status decides the fill; only "blocked" also colours the outline, as on the original map. */
function shapeLook(el: ShapeEl): { fill: string; fillStyle: FillStyle; stroke: string } {
  const s = el.status;
  if (!s) return { fill: el.fill, fillStyle: el.fillStyle, stroke: el.stroke };
  return {
    fill: STATUS[s].fill,
    fillStyle: s === 'plain' ? 'none' : el.fillStyle === 'none' ? 'hachure' : el.fillStyle,
    stroke: s === 'blocked' ? STATUS.blocked.stroke : el.stroke,
  };
}

export function drawShape(p: Painter, el: ShapeEl, names: Record<StatusKey, Bi>): Op[] {
  const pts = at(el, shapeOutline(el.kind, el.w, el.h));
  const look = shapeLook(el);
  const ops = [...fillOps(p, pts, look.fill, look.fillStyle), outlineOp(p, pts, el, look.stroke)];
  if (el.kind === 'cylinder') ops.push(cylinderRim(p, el, look.stroke));
  const color = textOn(p, look.fill, look.fillStyle);
  const halo = patterned(look.fillStyle);
  ops.push(...blocksOf(el, p.lang).flatMap((b) => textOps(p, b, { halo, color })));
  if (el.badge) ops.push(...drawBadge(p, el, el.badge, names));
  return ops;
}

/** The front edge of the lid, which is not part of the outline. */
function cylinderRim(p: Painter, el: ShapeEl, stroke: string): Op {
  const ry = Math.min(el.h * 0.15, el.w * 0.2);
  const pts = arcPoints(el.x + el.w / 2, el.y + ry, el.w / 2, ry, Math.PI, 0);
  return strokeOp(openPath(p, pts), themed(stroke, p.theme), el.strokeWidth, dashOf(el.strokeStyle, el.strokeWidth));
}

function drawBadge(p: Painter, el: ShapeEl, badge: Badge, names: Record<StatusKey, Bi>): Op[] {
  const tone = STATUS[badge.status];
  const { box, block } = badgeBlock(el, badge, names, p.lang);
  const pts = corners(box);
  return [
    { t: 'path', d: plain(pts), fill: themed(tone.fill, p.theme, 'fill') },
    outlineOp(p, pts, { strokeWidth: 1.4, strokeStyle: 'solid' }, tone.stroke, 0.5),
    ...textOps(p, block),
  ];
}

export function drawNote(p: Painter, el: NoteEl): Op[] {
  const pts = corners(el);
  const tone = el.status && STATUS[el.status];
  // A note without a fill is still a piece of paper.
  const bare = !tone && el.fillStyle === 'none';
  const fill = tone ? tone.fill : bare ? '#ffffff' : el.fill;
  const style: FillStyle = tone || bare ? 'solid' : el.fillStyle;
  const color = textOn(p, fill, style);
  return [
    // Patterns need paper behind them too, or the board would show through the note.
    ...(patterned(style) ? fillOps(p, pts, '#ffffff', 'solid', 0.92) : []),
    ...fillOps(p, pts, fill, style, style === 'solid' ? 0.92 : undefined),
    outlineOp(p, pts, { ...el, strokeWidth: el.strokeWidth * 0.9 }, tone ? tone.stroke : el.stroke, 0.75),
    ...blocksOf(el, p.lang).flatMap((b) => textOps(p, b, { halo: patterned(style), color })),
  ];
}

const FRAME_LINE = '#ced4da';

export function drawFrame(p: Painter, el: FrameEl): Op[] {
  const pts = corners(el);
  // Untouched ink means the quiet grey of a lane, so frames stay behind their content.
  const plainInk = el.stroke === INK;
  return [
    ...fillOps(p, pts, el.fill, el.fillStyle, el.fillStyle === 'solid' ? 0.45 : undefined),
    outlineOp(p, pts, { ...el, strokeWidth: el.strokeWidth * 0.83 }, plainInk ? FRAME_LINE : el.stroke, 0.45),
    ...blocksOf(el, p.lang).flatMap((b) => textOps(p, b, { color: plainInk ? undefined : themed(el.stroke, p.theme), halo: patterned(el.fillStyle) })),
  ];
}

export function drawText(p: Painter, el: TextEl): Op[] {
  const [b] = blocksOf(el, p.lang);
  const ops = textOps(p, b);
  if (!el.underline || !b.text) return ops;
  const w = Math.max(b.layout.w, el.fontSize);
  const x = b.anchor === 'left' ? el.x : b.anchor === 'right' ? el.x + el.w - w : el.x + (el.w - w) / 2;
  const y = el.y + b.layout.h - b.layout.lineH + b.layout.ascent + el.fontSize * (UNDERLINE_ROOM + 0.1);
  // Drawn in the direction of writing, so the longer end of the stroke comes last.
  const ends: [Pt, Pt] = [{ x, y }, { x: x + w, y }];
  if (textDir(b.text, p.lang) === 'rtl') ends.reverse();
  const sw = Math.max(1.6, el.fontSize * 0.075);
  return [...ops, strokeOp(segment(p.r, ends[0], ends[1], p.rough * 0.8), themed(el.stroke, p.theme), sw)];
}

export function drawTable(p: Painter, el: TableEl): Op[] {
  const w = el.cols.reduce((a, b) => a + b, 0);
  const h = el.rows.reduce((a, b) => a + b, 0);
  const box = { x: el.x, y: el.y, w, h };
  const color = themed(el.stroke, p.theme);
  const dash = dashOf(el.strokeStyle, el.strokeWidth);
  const amp = p.rough * 0.5;
  const ops: Op[] = [];
  const headStyle = el.fillStyle === 'none' ? 'hachure' : el.fillStyle;
  if (el.header) ops.push(...fillOps(p, corners({ ...box, h: el.rows[0] }), el.fill, headStyle));
  const line = (a: Pt, b: Pt) => segment(p.r, a, b, amp);
  const inner: string[] = [];
  let y = el.y;
  el.rows.slice(0, -1).forEach((row, i) => {
    y += row;
    // The rule under the header is drawn twice, like a pen pressing harder.
    for (let pass = i === 0 && el.header ? 2 : 1; pass; pass--) inner.push(line({ x: el.x, y }, { x: el.x + w, y }));
  });
  const xs = columnEdges(el, p.lang);
  xs.slice(1).forEach((x, i) => {
    const edge = p.lang === 'ar' ? xs[i] : x;
    inner.push(line({ x: edge, y: el.y }, { x: edge, y: el.y + h }));
  });
  if (inner.length) ops.push(strokeOp(inner.join(' '), color, el.strokeWidth * 0.75, dash));
  ops.push(outlineOp(p, corners(box), el, el.stroke, 0.5));
  const onDark = el.header ? textOn(p, el.fill, headStyle) : undefined;
  for (const b of blocksOf(el, p.lang)) {
    const head = el.header && b.item?.startsWith('0,');
    ops.push(...textOps(p, b, { halo: head && patterned(headStyle), color: head ? onDark : undefined }));
  }
  return ops;
}
