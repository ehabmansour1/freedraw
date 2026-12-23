import { normalizeSearch } from '@/engine/text';

/**
 * Finding text the way a reader does (أ equals ا, ة equals ه, marks do not
 * count) while still knowing which characters of the original matched, so that
 * they can be marked or replaced.
 */

export interface Range {
  from: number;
  to: number;
}

interface Folded {
  s: string;
  /** For every character of s, the part of the original it came from. */
  src: Range[];
}

const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
const memo = new Map<string, Folded>();
const MEMO_LIMIT = 4000;

export function fold(text: string): Folded {
  const hit = memo.get(text);
  if (hit) return hit;
  let s = '';
  const src: Range[] = [];
  for (const { segment, index } of segmenter.segment(text)) {
    const range = { from: index, to: index + segment.length };
    // Runs of blanks and line breaks count as one space, as in normalizeSearch.
    const plain = /^\s+$/.test(segment) ? (s && !s.endsWith(' ') ? ' ' : '') : normalizeSearch(segment);
    s += plain;
    for (let i = 0; i < plain.length; i++) src.push(range);
  }
  const out = { s, src };
  if (memo.size >= MEMO_LIMIT) memo.clear();
  memo.set(text, out);
  return out;
}

/** Every place where `query` occurs, in reading order and without overlaps. */
export function findAll(text: string, query: string): Range[] {
  const q = normalizeSearch(query);
  if (!q) return [];
  const { s, src } = fold(text);
  const out: Range[] = [];
  for (let i = s.indexOf(q); i >= 0; i = s.indexOf(q, i + q.length)) {
    const from = src[i].from;
    const last = out[out.length - 1];
    // Two halves of one ligature share a source; it can only belong to one match.
    if (last && from < last.to) continue;
    out.push({ from, to: src[i + q.length - 1].to });
  }
  return out;
}

/** Replaces the matched characters themselves; everything around them stays as it was. */
export function replaceAll(text: string, query: string, by: string): string {
  let out = '';
  let at = 0;
  for (const { from, to } of findAll(text, query)) {
    out += text.slice(at, from) + by;
    at = to;
  }
  return out + text.slice(at);
}
