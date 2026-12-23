import { bi, pick } from '@/engine/theme';
import type { Bi, El, Lang, TableEl } from '@/engine/types';
import type { EditingTarget } from '../store';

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

export function withRow(el: TableEl): TableEl {
  const height = el.rows[el.rows.length - 1];
  return { ...el, cells: [...el.cells, el.cols.map(() => bi())], rows: [...el.rows, height], h: el.h + height };
}

/** The cell below, or null in the last row. */
export function cellBelow(el: TableEl, t: EditingTarget): EditingTarget | null {
  const [row, col] = cellOf(t);
  return row + 1 < el.rows.length ? { ...t, item: `${row + 1},${col}` } : null;
}
