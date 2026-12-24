import { bi, pick } from '@/engine/theme';
import type { Bi, El, Lang, Milestone, StatusKey, TableEl, TimelineEl } from '@/engine/types';
import { resizeAbout } from '../actions/sizing';
import { newId, type EditingTarget } from '../store';

/** Reading and writing the text that is being typed. */

const cellOf = (t: EditingTarget) => (t.item ?? '0,0').split(',').map(Number) as [row: number, col: number];

function valueOf(el: El, t: EditingTarget): Bi | string | null {
  switch (el.type) {
    case 'shape':
      return t.field === 'title' ? el.title : t.field === 'body' ? el.body : (el.badge?.text ?? null);
    case 'note':
      return t.field === 'title' ? el.title : t.field === 'body' ? el.body : el.tag;
    case 'text':
      return el.text;
    case 'line':
      return el.label;
    case 'frame':
      return el.title;
    case 'timeline': {
      if (!t.item) return el.title;
      const item = el.items.find((m) => m.id === t.item);
      return (t.field === 'title' ? item?.title : item?.body) ?? null;
    }
    case 'table': {
      const [row, col] = cellOf(t);
      return el.cells[row]?.[col] ?? null;
    }
    case 'pen':
    case 'image':
    case 'legend':
      return null;
  }
}

export interface FieldText {
  /** The side of the language the board is shown in. */
  own: string;
  /** What the other language says, shown until this side has a text of its own. */
  other: string;
}

/** null when the element no longer has this field. */
export function readField(el: El, t: EditingTarget, lang: Lang): FieldText | null {
  const v = valueOf(el, t);
  if (v === null) return null;
  return typeof v === 'string' ? { own: v, other: '' } : { own: v[lang], other: v[lang] ? '' : pick(v, lang) };
}

/** The element with a new text on one side of a field. The other language stays as it is. */
export function writeField(el: El, t: EditingTarget, lang: Lang, text: string): El {
  const put = (b: Bi): Bi => ({ ...b, [lang]: text });
  switch (el.type) {
    case 'shape':
      if (t.field === 'badge') return el.badge ? { ...el, badge: { ...el.badge, text: put(el.badge.text) } } : el;
      return t.field === 'title' ? { ...el, title: put(el.title) } : { ...el, body: put(el.body) };
    case 'note':
      if (t.field === 'tag') return { ...el, tag: text };
      return t.field === 'title' ? { ...el, title: put(el.title) } : { ...el, body: put(el.body) };
    case 'text':
      return { ...el, text: put(el.text) };
    case 'line':
      return { ...el, label: put(el.label) };
    case 'frame':
      return { ...el, title: put(el.title) };
    case 'timeline': {
      if (!t.item) return { ...el, title: put(el.title) };
      const field = t.field === 'title' ? 'title' : 'body';
      return { ...el, items: el.items.map((m) => (m.id === t.item ? { ...m, [field]: put(m[field]) } : m)) };
    }
    case 'table': {
      const [row, col] = cellOf(t);
      return { ...el, cells: el.cells.map((cells, r) => (r === row ? cells.map((c, i) => (i === col ? put(c) : c)) : cells)) };
    }
    case 'pen':
    case 'image':
    case 'legend':
      return el;
  }
}

/* ---------------------------------------------------- rows, columns, milestones */

const sum = (sizes: readonly number[]) => sizes.reduce((a, b) => a + b, 0);
const inserted = <T>(list: readonly T[], at: number, item: T): T[] => [...list.slice(0, at), item, ...list.slice(at)];
const without = <T>(list: readonly T[], at: number): T[] => list.filter((_, i) => i !== at);

/** The table with other rows. Its top edge stays in place. */
const withRows = (el: TableEl, next: Pick<TableEl, 'cells' | 'rows'>): TableEl => ({
  ...el, ...next, ...resizeAbout(el, el.w, sum(next.rows), 0.5, 0, el.angle),
});

/** The table with other columns. The side where reading starts stays in place. */
const withCols = (el: TableEl, next: Pick<TableEl, 'cells' | 'cols'>, lang: Lang): TableEl => ({
  ...el, ...next, ...resizeAbout(el, sum(next.cols), el.h, lang === 'ar' ? 1 : 0, 0, el.angle),
});

/** An empty row in front of row `at`, or at the end. It is as low as the lowest one: long texts stay where they are. */
export function withRow(el: TableEl, at = el.rows.length): TableEl {
  const alike = el.header && el.rows.length > 1 ? el.rows.slice(1) : el.rows;
  return withRows(el, { cells: inserted(el.cells, at, el.cols.map(() => bi())), rows: inserted(el.rows, at, Math.min(...alike)) });
}

/** An empty column in front of column `at`, as wide as the others are on average. Column 0 is where reading starts. */
export function withColumn(el: TableEl, at: number, lang: Lang): TableEl {
  const width = Math.round(sum(el.cols) / el.cols.length);
  return withCols(el, { cells: el.cells.map((row) => inserted(row, at, bi())), cols: inserted(el.cols, at, width) }, lang);
}

/** A table keeps its last row. */
export function withoutRow(el: TableEl, at: number): TableEl {
  if (el.rows.length < 2 || !(at in el.rows)) return el;
  return withRows(el, { cells: without(el.cells, at), rows: without(el.rows, at) });
}

/** A table keeps its last column. */
export function withoutColumn(el: TableEl, at: number, lang: Lang): TableEl {
  if (el.cols.length < 2 || !(at in el.cols)) return el;
  return withCols(el, { cells: el.cells.map((row) => without(row, at)), cols: without(el.cols, at) }, lang);
}

/** Milestones move closer together until each has only this much room; from then on the timeline gets wider. */
const SLOT = 120;

/**
 * The timeline with a new, empty milestone behind the one with the id `after`,
 * and the id of the new one. It comes first for null, and last when nobody has
 * that id. The timeline grows to both sides, which is the same in both languages.
 */
export function withMilestone(el: TimelineEl, after: string | null): { el: TimelineEl; id: string } {
  const id = newId();
  const before = el.items.findIndex((m) => m.id === after);
  const at = after === null ? 0 : before < 0 ? el.items.length : before + 1;
  const items = inserted<Milestone>(el.items, at, { id, title: bi(), body: bi(), status: 'plain' });
  const slot = Math.min(SLOT, el.w / Math.max(1, el.items.length));
  const w = Math.max(el.w, Math.round(items.length * slot));
  return { el: { ...el, ...resizeAbout(el, w, el.h, 0.5, 0, el.angle), items }, id };
}

/** A timeline keeps its last milestone. */
export const withoutMilestone = (el: TimelineEl, id: string): TimelineEl =>
  el.items.length < 2 ? el : { ...el, items: el.items.filter((m) => m.id !== id) };

export const withMilestoneStatus = (el: TimelineEl, id: string, status: StatusKey): TimelineEl => ({
  ...el, items: el.items.map((m) => (m.id === id ? { ...m, status } : m)),
});

/** The milestone one step earlier or later. */
export function withMilestoneMoved(el: TimelineEl, id: string, by: 1 | -1): TimelineEl {
  const from = el.items.findIndex((m) => m.id === id);
  const to = from + by;
  if (from < 0 || to < 0 || to >= el.items.length) return el;
  return { ...el, items: inserted(without(el.items, from), to, el.items[from]) };
}

/** The cell below, or null in the last row. */
export function cellBelow(el: TableEl, t: EditingTarget): EditingTarget | null {
  const [row, col] = cellOf(t);
  return row + 1 < el.rows.length ? { ...t, item: `${row + 1},${col}` } : null;
}
