import type { Lang } from '@/engine/types';
import type { BoardItem } from '@/sync/boards';

export type Order = 'changed' | 'created' | 'title';
export type View = 'all' | 'starred' | 'trash';

export const viewOf = (raw: string | null): View => (raw === 'starred' || raw === 'trash' ? raw : 'all');

/** Newest first, or by name the way people of that language look things up. */
export function sorted(items: readonly BoardItem[], order: Order, lang: Lang): BoardItem[] {
  if (order === 'title') {
    // Boards without a name come last: nobody looks for them by name.
    const names = new Intl.Collator(lang, { numeric: true, sensitivity: 'base' });
    return [...items].sort((a, b) => Number(!a.title) - Number(!b.title) || names.compare(a.title, b.title) || b.updatedAt - a.updatedAt);
  }
  const time = (b: BoardItem) => (order === 'created' ? b.createdAt : b.updatedAt);
  return [...items].sort((a, b) => time(b) - time(a));
}

/** Everything between two boards, both included, as after a click with Shift. */
export function between(ids: readonly string[], from: string, to: string): string[] {
  const a = ids.indexOf(from);
  const b = ids.indexOf(to);
  return a < 0 || b < 0 ? [to] : ids.slice(Math.min(a, b), Math.max(a, b) + 1);
}

/** Days until something in the trash is deleted, when the trash keeps things for so many days. Today counts. */
export const daysLeft = (trashedAt: number, kept: number, now = Date.now()) => Math.max(1, Math.ceil(kept - (now - trashedAt) / (24 * 60 * 60_000)));
