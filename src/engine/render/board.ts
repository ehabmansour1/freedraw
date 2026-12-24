import { arrowHead, corners, ellipse, segment } from '../sketch';
import { INK, LINE_KIND, LINE_KINDS, pick, STATUS, STATUS_KEYS, themed } from '../theme';
import type { Bi, Box, El, LegendEl, LineKind, Op, StatusKey, TimelineEl } from '../types';
import { makeBlock } from './blocks';
import { layoutTimeline } from './layout';
import { fillOps, outlineOp, strokeOp, textOps, type Painter } from './paint';

/** The legend and the timeline. */

export function drawTimeline(p: Painter, el: TimelineEl): Op[] {
  const { blocks, lineY, xs } = layoutTimeline(el, p.lang);
  const ink = themed(el.stroke, p.theme);
  const from = { x: el.x + 24, y: lineY };
  const to = { x: el.x + el.w - 24, y: lineY };
  // Time runs in the direction of reading.
  const [a, b] = p.lang === 'ar' ? [to, from] : [from, to];
  const amp = p.rough * 0.6;
  const axis = [segment(p.r, a, b, amp), segment(p.r, { ...a, y: lineY + (amp ? 1 : 0) }, b, amp), arrowHead(b, a)];
  const ops: Op[] = [strokeOp(axis.join(' '), ink, el.strokeWidth * 1.1)];
  el.items.forEach((m, i) => {
    const tone = STATUS[m.status];
    const c = { x: xs[i], y: lineY };
    ops.push(
      { t: 'path', d: ellipse(p.r, c, 13, 13, { amp: 0 }), fill: themed(tone.fill, p.theme, 'fill') },
      strokeOp(ellipse(p.r, c, 13, 13, { amp: p.rough }), themed(tone.stroke, p.theme), 1.6),
    );
  });
  return [...ops, ...blocks.flatMap((b2) => textOps(p, b2))];
}

interface LegendItems {
  statuses: StatusKey[];
  kinds: LineKind[];
}

/** The statuses that something on the board has. */
export function statusesOn(els: El[]): Set<StatusKey> {
  const out = new Set<StatusKey>();
  for (const el of els) {
    if (el.type === 'timeline') el.items.forEach((m) => out.add(m.status));
    else if (el.type === 'shape' || el.type === 'note') {
      if (el.status) out.add(el.status);
      if (el.type === 'shape' && el.badge) out.add(el.badge.status);
    }
  }
  return out;
}

/** What the board uses. An empty board gets the whole key, so a new legend is never blank. */
export function usedOn(els: El[]): LegendItems {
  const statuses = statusesOn(els);
  const kinds = new Set(els.flatMap((el) => (el.type === 'line' ? [el.kind] : [])));
  // An unnamed line explains nothing.
  kinds.delete('plain');
  if (statuses.size) return { statuses: STATUS_KEYS.filter((k) => statuses.has(k)), kinds: LINE_KINDS.filter((k) => kinds.has(k)) };
  if (kinds.size) return { statuses: [], kinds: LINE_KINDS.filter((k) => kinds.has(k)) };
  return { statuses: STATUS_KEYS, kinds: LINE_KINDS.filter((k) => k !== 'plain') };
}

const ROW = 40;
const SWATCH = 34;
const SAMPLE = 40;
const GAP = 12;
const BETWEEN = 26;

function legendLayout(p: Pick<Painter, 'lang'>, w: number, { statuses, kinds }: LegendItems, names: Record<StatusKey, Bi>) {
  const label = (b: Bi) =>
    makeBlock({ field: 'name', text: pick(b, p.lang), x: 0, w: 0, font: 'hand', size: 17, role: 'body', lang: p.lang, anchor: p.lang === 'ar' ? 'right' : 'left', wrap: false });
  const flow = <T extends string>(keys: T[], name: (k: T) => Bi, lead: number) => {
    const cells = keys.map((key) => ({ key, block: label(name(key)) }));
    const widest = Math.max(1, ...cells.map((c) => c.block.layout.w)) + lead + GAP;
    const cols = Math.max(1, Math.min(keys.length, Math.floor((w + BETWEEN) / (widest + BETWEEN))));
    return { cells, cols, step: Math.max(widest, w / cols), rows: Math.ceil(keys.length / cols) };
  };
  const s = flow(statuses, (k) => names[k], SWATCH);
  const k = flow(kinds, (key) => LINE_KIND[key].name, SAMPLE);
  return { s, k, height: (s.rows + k.rows) * ROW };
}

export const legendHeight = (lang: Painter['lang'], w: number, items: LegendItems, names: Record<StatusKey, Bi>) =>
  legendLayout({ lang }, w, items, names).height;

export function drawLegend(p: Painter, el: LegendEl, items: LegendItems, names: Record<StatusKey, Bi>): Op[] {
  const { s, k } = legendLayout(p, el.w, items, names);
  const rtl = p.lang === 'ar';
  /** Box of the sample at the start of a cell; the name follows it. */
  const place = (i: number, cols: number, step: number, top: number, w: number, h: number): Box => {
    const lead = (i % cols) * step;
    return { x: rtl ? el.x + el.w - lead - w : el.x + lead, y: top + Math.floor(i / cols) * ROW + (ROW - h) / 2, w, h };
  };
  const named = (block: (typeof s.cells)[number]['block'], at: Box): Op[] => {
    block.box = { ...block.box, x: rtl ? at.x - GAP : at.x + at.w + GAP, y: at.y + (at.h - block.layout.h) / 2 };
    return textOps(p, block);
  };
  const ops: Op[] = [];
  s.cells.forEach(({ key, block }, i) => {
    const at = place(i, s.cols, s.step, el.y, SWATCH, 22);
    const pts = corners(at);
    if (key !== 'plain') ops.push(...fillOps(p, pts, STATUS[key].fill, 'hachure'));
    ops.push(outlineOp(p, pts, { strokeWidth: 1.5, strokeStyle: 'solid' }, key === 'blocked' ? STATUS.blocked.stroke : INK, 0.5), ...named(block, at));
  });
  k.cells.forEach(({ key, block }, i) => {
    const kind = LINE_KIND[key];
    const at = place(i, k.cols, k.step, el.y + s.rows * ROW, SAMPLE, 0);
    const [a, b] = rtl ? [{ x: at.x + at.w, y: at.y }, { x: at.x, y: at.y }] : [{ x: at.x, y: at.y }, { x: at.x + at.w, y: at.y }];
    const color = themed(kind.stroke, p.theme);
    ops.push(strokeOp(segment(p.r, a, b, p.rough), color, 1.9, kind.dash ?? undefined));
    if (kind.end === 'arrow') ops.push(strokeOp(arrowHead(b, a), color, 1.9));
    if (kind.start === 'arrow') ops.push(strokeOp(arrowHead(a, b), color, 1.9));
    ops.push(...named(block, at));
  });
  return ops;
}

