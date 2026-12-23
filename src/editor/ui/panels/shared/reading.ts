import type { Box, Lang } from '@/engine/types';

/** Things less than this apart in height are read as one row. */
const ROW = 60;

/** Reading order of a board: rows from the top, each from the side where reading starts. */
export function inReadingOrder<T>(items: readonly T[], boxOf: (item: T) => Box, lang: Lang): T[] {
  const start = (b: Box) => (lang === 'ar' ? -(b.x + b.w) : b.x);
  const list = items.map((item) => ({ item, box: boxOf(item) })).sort((a, b) => a.box.y - b.box.y);
  const rows: (typeof list)[] = [];
  for (const entry of list) {
    const row = rows[rows.length - 1];
    if (row && entry.box.y - row[0].box.y < ROW) row.push(entry);
    else rows.push([entry]);
  }
  return rows.flatMap((row) => row.sort((a, b) => start(a.box) - start(b.box)).map((e) => e.item));
}
