import { mirrorEl } from '@/engine/mirror';
import type { El, Lang } from '@/engine/types';
import { Board } from '@/templates/kit';

/**
 * Small drawings for ordinary pages, written with the language of the
 * templates: once, counted from the side where reading starts.
 */
export function drawing(id: string, lang: Lang, fill: (board: Board) => void): El[] {
  const board = new Board(id, ['', '']);
  fill(board);
  const { elements } = board.scene();
  return lang === 'ar' ? elements : elements.map(mirrorEl);
}
