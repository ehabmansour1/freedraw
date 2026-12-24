import { resolver } from '@/editor/actions/units';
import { els, type EditorState } from '@/editor/store';
import { boundsOf, boxHit, center, elBox, growBox, unionBox } from '@/engine/geometry';
import { usedOn } from '@/engine/render/board';
import { DEFAULT_STYLE, LINE_KIND, pick, STATUS } from '@/engine/theme';
import type { Bi, Box, El, FrameEl, Lang, TableEl } from '@/engine/types';
import { readingOrder } from '@/export/pdf';

/** A board in words, for an AI app. */

const said = (b: Bi) => (b.ar || b.en ? { ...(b.ar && { ar: b.ar }), ...(b.en && { en: b.en }) } : undefined);
const round = (v: number) => Math.round(v);
export const boxOf = (b: Box) => [round(b.x), round(b.y), round(b.w), round(b.h)];

const cut = (text: string, most: number) => (text.length > most ? `${text.slice(0, most)}…` : text);

function style(el: El) {
  const own = {
    color: el.stroke === DEFAULT_STYLE.stroke ? undefined : el.stroke,
    fill: el.fillStyle === 'none' ? undefined : el.fill,
    fillStyle: el.fillStyle === 'none' ? undefined : el.fillStyle,
    strokeStyle: el.strokeStyle === 'solid' ? undefined : el.strokeStyle,
    strokeWidth: el.strokeWidth === DEFAULT_STYLE.strokeWidth ? undefined : el.strokeWidth,
    opacity: el.opacity === 100 ? undefined : el.opacity,
    ...('font' in el && { font: el.font }),
    ...('fontSize' in el && { fontSize: el.fontSize }),
    ...('align' in el && { align: el.align }),
  };
  return own;
}

/** What the statuses and arrows that are used here are called, which is what people read in a legend. */
export function namesOn(s: EditorState): { statuses: Record<string, Bi>; arrows: Record<string, Bi> } {
  const { statuses, kinds } = usedOn(els(s));
  return {
    statuses: Object.fromEntries(statuses.map((k) => [k, s.settings.statusNames[k] ?? STATUS[k].name])),
    arrows: Object.fromEntries(kinds.map((k) => [k, LINE_KIND[k].name])),
  };
}

/** So much of one table goes into an answer. */
const MAX_CELLS = 14_000;

function rowsOf(el: TableEl, from: number) {
  const cells: object[][] = [];
  let room = MAX_CELLS;
  for (const row of el.cells.slice(from)) {
    const texts = row.map((cell) => said(cell) ?? {});
    room -= JSON.stringify(texts).length;
    if (room < 0 && cells.length) break;
    cells.push(texts);
  }
  const next = from + cells.length;
  return { cells, ...(cells.length < el.cells.length && { rows: el.cells.length, first_row: from, ...(next < el.cells.length && { next_row: next }) }) };
}

function content(el: El, s: EditorState, { detail, firstRow }: Detail): Record<string, unknown> {
  switch (el.type) {
    case 'shape':
      return {
        shape: el.kind, title: said(el.title), body: said(el.body), status: el.status ?? undefined,
        badge: el.badge ? { status: el.badge.status, text: said(el.badge.text), corner: el.badge.pos === 'te' ? 'top_end' : 'bottom_start' } : undefined,
      };
    case 'note':
      return { title: said(el.title), body: said(el.body), tag: el.tag || undefined, status: el.status ?? undefined };
    case 'text':
      return { text: said(el.text), underline: el.underline || undefined };
    case 'line':
      return {
        from: el.start?.id, to: el.end?.id, label: said(el.label), kind: el.kind,
        ...(detail && { routing: el.routing, startHead: el.startHead, endHead: el.endHead, label_at: el.labelAt, points: pairs(el.pts, 2, el) }),
      };
    case 'frame':
      return { title: said(el.title) };
    case 'image':
      return { alt: said(el.alt) };
    case 'timeline':
      return { title: said(el.title), milestones: el.items.map((m) => ({ id: m.id, title: said(m.title), body: said(m.body), status: m.status })) };
    case 'table':
      return { header: el.header, ...rowsOf(el, Math.min(firstRow ?? 0, el.rows.length - 1)), ...(detail && { columnWidths: el.cols.map(round), rowHeights: el.rows.map(round) }) };
    case 'pen':
      return { mode: el.mode, point_count: el.pts.length / 3, ...(detail && { points: pairs(el.pts, 3, el) }) };
    case 'legend':
      return { explains: namesOn(s) };
  }
}

/** More points than this say nothing new about a stroke. */
const MAX_PAIRS = 200;

/** Points as they are on the board, not counted from the item. */
function pairs(pts: number[], step: number, at: { x: number; y: number }): [number, number][] {
  const count = pts.length / step;
  return Array.from({ length: Math.min(count, MAX_PAIRS) }, (_, n) => {
    const i = step * (count > MAX_PAIRS ? Math.round((n * (count - 1)) / (MAX_PAIRS - 1)) : n);
    return [round(pts[i] + at.x), round(pts[i + 1] + at.y)];
  });
}

/** The name of an item in the tools: people know a line as an arrow. */
export const typeName = (el: El) => (el.type === 'line' ? 'arrow' : el.type);

export interface Item {
  id: string;
  type: string;
  box: number[];
  [field: string]: unknown;
}

interface Detail {
  /** Also what it looks like. */
  detail?: boolean;
  /** Where to begin in a long table. */
  firstRow?: number;
}

/** One item may fill an answer, but not more. */
export const MAX_ITEM = 32_000;
const MAX_WORDS = 1_000;

function shortened(value: unknown): unknown {
  if (typeof value === 'string') return cut(value, MAX_WORDS);
  if (Array.isArray(value)) return value.map(shortened);
  return value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([key, v]) => [key, shortened(v)])) : value;
}

export function describeItem(el: El, s: EditorState, o: Detail = {}): Item {
  const item = everything(el, s, o);
  return JSON.stringify(item).length > MAX_ITEM ? { ...(shortened(item) as Item), shortened: 'Texts that end in … are longer on the board.' } : item;
}

function everything(el: El, s: EditorState, o: Detail): Item {
  const box = elBox(el, resolver(s));
  return {
    id: el.id,
    type: typeName(el),
    box: boxOf(box),
    ...content(el, s, o),
    frame: el.frame ?? undefined,
    group: el.groups.at(-1),
    locked: el.locked || undefined,
    link: el.link ?? undefined,
    angle: el.angle ? round((el.angle * 180) / Math.PI) : undefined,
    ...(o.detail && style(el)),
  };
}

/** The first words of an item as the board shows them, so that a list of ids can be told apart. */
export function label(el: El, lang: Lang): string {
  const own = 'title' in el ? el.title : el.type === 'text' ? el.text : el.type === 'line' ? el.label : null;
  return own ? cut(pick(own, lang).replace(/\s+/g, ' ').trim(), 60) : '';
}

/** What a slide is about: its own title, or else the largest writing in it. */
export function slideTitle(frame: FrameEl, s: EditorState): string {
  const own = label(frame, s.viewLang);
  if (own) return own;
  const size = (el: El) => ('fontSize' in el ? el.fontSize : 0);
  const inside = els(s).filter((el) => el.frame === frame.id && el.type !== 'line' && label(el, s.viewLang)).sort((a, b) => size(b) - size(a) || a.y - b.y);
  return inside[0] ? label(inside[0], s.viewLang) : '';
}

/** Everything on the board, in the order of reading: frames first, each followed by what is in it. */
export function inReadingOrder(s: EditorState): El[] {
  const resolve = resolver(s);
  const sorted = (list: El[]) => readingOrder(list.map((el) => ({ ...elBox(el, resolve), el })), s.viewLang).map((it) => it.el);
  const children = new Map<string | null, El[]>();
  const known = new Set(els(s).filter((el) => el.type === 'frame').map((el) => el.id));
  for (const el of els(s)) {
    const home = el.frame && known.has(el.frame) ? el.frame : null;
    children.set(home, [...(children.get(home) ?? []), el]);
  }
  const out: El[] = [];
  const seen = new Set<string>();
  const add = (home: string | null) => {
    const list = children.get(home) ?? [];
    // Arrows make sense once the things they connect are known.
    const lines = list.filter((el) => el.type === 'line');
    for (const el of [...sorted(list.filter((e) => e.type !== 'line')), ...lines]) {
      if (seen.has(el.id)) continue;
      seen.add(el.id);
      out.push(el);
      if (el.type === 'frame') add(el.id);
    }
  };
  add(null);
  // Frames that lie in each other in a circle are reached from nowhere.
  return [...out, ...els(s).filter((el) => !seen.has(el.id))];
}

export const contentBox = (s: EditorState): Box | null => boundsOf(els(s), resolver(s));

/** Things that are so far away from the rest were lost there, not put there. */
const FAR = 10_000;

/** Where the drawing is, without single things far out. New items next to those would be lost as well. */
export function mainBox(s: EditorState): Box | null {
  const all = contentBox(s);
  if (!all || Math.max(all.w, all.h) < FAR) return all;
  const resolve = resolver(s);
  const boxes = els(s).map((el) => elBox(el, resolve));
  const middle = (values: number[]) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)];
  const [x, y] = [middle(boxes.map((b) => center(b).x)), middle(boxes.map((b) => center(b).y))];
  const off = (b: Box) => Math.hypot(center(b).x - x, center(b).y - y);
  let heap = boxes.reduce((best, b) => (off(b) < off(best) ? b : best));
  for (let [rest, before] = [boxes, -1]; rest.length !== before; ) {
    before = rest.length;
    rest = rest.filter((b) => {
      const near = boxHit(growBox(heap, FAR), b);
      if (near) heap = unionBox(heap, b);
      return !near;
    });
  }
  return heap;
}
