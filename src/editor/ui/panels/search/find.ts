import { fitted } from '@/editor/actions/sizing';
import { elBox } from '@/engine/geometry';
import type { El, Lang } from '@/engine/types';
import { findAll, replaceAll, type Range } from '../shared/fold';
import { inReadingOrder } from '../shared/reading';
import { mapTexts, textsOf } from '../shared/texts';

export interface Match {
  id: string;
  /** The first text of the element that matches, preferably in the language on screen. */
  text: string;
  range: Range;
  /** Set when only the text of the other language matches, which is not visible now. */
  hiddenIn: Lang | null;
}

/** Elements with matching text, in reading order. */
export function searchBoard(els: readonly El[], query: string, lang: Lang): Match[] {
  if (!query.trim()) return [];
  const byId = new Map(els.map((e) => [e.id, e]));
  const hits = els.flatMap((el) => {
    let hidden: Match | null = null;
    for (const bit of textsOf(el)) {
      const [range] = findAll(bit.text, query);
      if (!range) continue;
      const match = { id: el.id, text: bit.text, range };
      if (bit.lang === null || bit.lang === lang) return [{ el, match: { ...match, hiddenIn: null } }];
      hidden ??= { ...match, hiddenIn: bit.lang };
    }
    return hidden ? [{ el, match: hidden }] : [];
  });
  return inReadingOrder(hits, (h) => elBox(h.el, (id) => byId.get(id)), lang).map((h) => h.match);
}

/** Elements whose texts change when every match is replaced. Locked ones stay as they are. */
export function replaceIn(els: readonly El[], query: string, by: string, lang: Lang): El[] {
  return els.flatMap((el) => {
    if (el.locked) return [];
    const next = mapTexts(el, (text) => replaceAll(text, query, by));
    return next === el ? [] : [fitted(next, lang)];
  });
}

const AROUND = 26;

/** A short piece of the text around a match, cut between words. */
export function snippet(text: string, { from, to }: Range): { before: string; hit: string; after: string } {
  const flat = (s: string) => s.replace(/\s+/g, ' ');
  let before = flat(text.slice(0, from));
  let after = flat(text.slice(to));
  if (before.length > AROUND) before = `…${before.slice(-AROUND).replace(/^\S*\s/, '')}`;
  if (after.length > AROUND) after = `${after.slice(0, AROUND).replace(/\s\S*$/, '')}…`;
  return { before, hit: flat(text.slice(from, to)), after };
}
