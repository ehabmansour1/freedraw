import type { Bi, TableEl } from '@/engine/types';
import { align, mergeOrder } from './merge-list';

/** Cells, rows and columns of a table that two people changed. */

type Merge = <T>(base: T | undefined, local: T, remote: T) => T;
type Grid = Pick<TableEl, 'cells' | 'cols' | 'rows' | 'w' | 'h'>;

const EMPTY: Bi = { ar: '', en: '' };

/** Empty cells are left out, so that a new row or column does not make its neighbours look new. */
const sign = (cells: Bi[]) => JSON.stringify(cells.flatMap((c) => [c.ar, c.en]).filter(Boolean));
const rowSigns = (t: TableEl) => t.cells.map(sign);
const colSigns = (t: TableEl) => t.cols.map((_, c) => sign(t.cells.map((row) => row[c])));

/** Rows and columns have no ids. These keys name them: `=3` was number 3 before, others are new. */
interface Side {
  table: TableEl;
  rows: Map<string, number>;
  cols: Map<string, number>;
}

function sideOf(base: TableEl | null, table: TableEl, name: string): Side {
  const keys = (before: string[] | null, after: string[]) =>
    new Map((before ? align(before, after) : after.map((_, i) => i)).map((at, i) => [at < 0 ? `${name}${i}` : `=${at}`, i]));
  return {
    table,
    rows: keys(base && rowSigns(base), rowSigns(table)),
    cols: keys(base && colSigns(base), colSigns(table)),
  };
}

const cellOf = (side: Side | null, row: string, col: string): Bi | undefined => {
  const r = side?.rows.get(row);
  const c = side?.cols.get(col);
  return r === undefined || c === undefined ? undefined : side!.table.cells[r][c];
};

const sameCell = (a: Bi | undefined, b: Bi | undefined) => !a || !b || (a.ar === b.ar && a.en === b.en);

export function mergeTable(base: TableEl | null, local: TableEl, remote: TableEl, merge: Merge): Grid {
  const sameSize = local.rows.length === remote.rows.length && local.cols.length === remote.cols.length;
  // Two tables without a common copy can only be matched cell by cell.
  if (!base && !sameSize) return local;

  const b = base && sideOf(base, base, '');
  const l = sideOf(base, local, 'l');
  const r = sideOf(base, remote, 'r');
  const order = (axis: 'rows' | 'cols') => {
    const across = axis === 'rows' ? 'cols' : 'rows';
    const edited = (side: Side) => (key: string) =>
      [...(b?.[across].keys() ?? [])].some((k) =>
        axis === 'rows' ? !sameCell(cellOf(b, key, k), cellOf(side, key, k)) : !sameCell(cellOf(b, k, key), cellOf(side, k, key)),
      );
    const keys = mergeOrder([...(b?.[axis].keys() ?? [])], [...l[axis].keys()], [...r[axis].keys()], edited(l), edited(r));
    // Each deleted what the other one kept. A table without rows is none.
    return keys.length ? keys : [...l[axis].keys()];
  };
  const rowKeys = order('rows');
  const colKeys = order('cols');

  const cells = rowKeys.map((row) =>
    colKeys.map((col) => {
      const [mine, theirs] = [cellOf(l, row, col), cellOf(r, row, col)];
      return mine && theirs ? merge(cellOf(b, row, col), mine, theirs) : (mine ?? theirs ?? EMPTY);
    }),
  );
  const sizes = (axis: 'rows' | 'cols', keys: string[]) =>
    keys.map((key) => {
      const [was, mine, theirs] = [b, l, r].map((side) => {
        const at = side?.[axis].get(key);
        return at === undefined ? undefined : side!.table[axis][at];
      });
      return mine !== undefined && theirs !== undefined ? merge(was, mine, theirs) : (mine ?? theirs)!;
    });
  const cols = sizes('cols', colKeys);
  const rows = sizes('rows', rowKeys);
  return { cells, cols, rows, w: total(cols, 'cols', 'w', local, remote), h: total(rows, 'rows', 'h', local, remote) };
}

/** The sizes add up to the box. Known sums are reused, because adding again could round differently. */
function total(sizes: number[], axis: 'cols' | 'rows', side: 'w' | 'h', ...known: TableEl[]): number {
  const match = known.find((t) => t[axis].length === sizes.length && t[axis].every((v, i) => v === sizes[i]));
  return match ? match[side] : sizes.reduce((sum, v) => sum + v, 0);
}
