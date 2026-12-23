import { normalizeSearch } from '@/engine/text';
import type { Bi, Lang } from '@/engine/types';

/** Finds and orders commands while somebody types, in either language. */

export interface Rankable {
  title: Bi;
  keywords?: string;
}

/** Readers type "الشبكة" for "شبكة", so the article may be missing from the text. */
const variants = (word: string) => (word.length > 4 && word.startsWith('ال') ? [word, word.slice(2)] : [word]);

/** Lower is better; -1 does not match. */
export function score(query: string, item: Rankable, lang: Lang): number {
  const q = normalizeSearch(query);
  if (!q) return 0;
  const own = normalizeSearch(item.title[lang]);
  const other = normalizeSearch(item.title[lang === 'ar' ? 'en' : 'ar']);
  const all = `${own} ${other} ${normalizeSearch(item.keywords ?? '')}`;
  // Every word has to be somewhere, in any order.
  if (!q.split(' ').every((word) => variants(word).some((v) => all.includes(v)))) return -1;
  const places: [string, number][] = [[own, 0], [other, 3]];
  for (const [title, base] of places) {
    for (const v of variants(q)) {
      if (title.startsWith(v)) return base;
      if (title.includes(` ${v}`)) return base + 1;
      if (title.includes(v)) return base + 2;
    }
  }
  return 6;
}

/** Matching items, best first; equally good ones keep their order. */
export const rank = <T extends Rankable>(query: string, items: readonly T[], lang: Lang): T[] =>
  items
    .map((item) => ({ item, points: score(query, item, lang) }))
    .filter((e) => e.points >= 0)
    .sort((a, b) => a.points - b.points)
    .map((e) => e.item);
