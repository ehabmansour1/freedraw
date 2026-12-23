import { pick } from '@/engine/theme';
import type { Bi, El, Lang } from '@/engine/types';

/** Every text an element carries, for search, replacing and naming things in lists. */

export interface TextBit {
  text: string;
  /** null: the text is the same in both languages, like the tag of a note. */
  lang: Lang | null;
}

type Change = (text: string, lang: Lang | null) => string;

const changeBi = (b: Bi, fn: Change): Bi => {
  const ar = b.ar && fn(b.ar, 'ar');
  const en = b.en && fn(b.en, 'en');
  return ar === b.ar && en === b.en ? b : { ar, en };
};

/** Same array when nothing in it changed, so an untouched element keeps its identity. */
function changeAll<T>(list: T[], fn: (item: T) => T): T[] {
  const next = list.map(fn);
  return next.some((item, i) => item !== list[i]) ? next : list;
}

/** Passes every text through `fn`. Returns the same element when nothing changed. */
export function mapTexts(el: El, fn: Change): El {
  const patch: Record<string, unknown> = {};
  const bi = (key: string, value: Bi) => {
    const next = changeBi(value, fn);
    if (next !== value) patch[key] = next;
  };
  switch (el.type) {
    case 'shape': {
      bi('title', el.title);
      bi('body', el.body);
      if (!el.badge) break;
      const text = changeBi(el.badge.text, fn);
      if (text !== el.badge.text) patch.badge = { ...el.badge, text };
      break;
    }
    case 'note': {
      bi('title', el.title);
      bi('body', el.body);
      const tag = el.tag && fn(el.tag, null);
      if (tag !== el.tag) patch.tag = tag;
      break;
    }
    case 'text':
      bi('text', el.text);
      break;
    case 'line':
      bi('label', el.label);
      break;
    case 'frame':
      bi('title', el.title);
      break;
    case 'image':
      bi('alt', el.alt);
      break;
    case 'timeline': {
      bi('title', el.title);
      const items = changeAll(el.items, (m) => {
        const title = changeBi(m.title, fn);
        const body = changeBi(m.body, fn);
        return title === m.title && body === m.body ? m : { ...m, title, body };
      });
      if (items !== el.items) patch.items = items;
      break;
    }
    case 'table': {
      const cells = changeAll(el.cells, (row) => changeAll(row, (cell) => changeBi(cell, fn)));
      if (cells !== el.cells) patch.cells = cells;
      break;
    }
    case 'pen':
    case 'legend':
      break;
  }
  return Object.keys(patch).length ? ({ ...el, ...patch } as El) : el;
}

export function textsOf(el: El): TextBit[] {
  const out: TextBit[] = [];
  mapTexts(el, (text, lang) => {
    out.push({ text, lang });
    return text;
  });
  return out;
}

/** One line that names an element in a list, or '' when it has no text. */
export function nameOf(el: El, lang: Lang): string {
  const bits = textsOf(el).filter((b) => b.text.trim());
  const own = bits.find((b) => b.lang === lang || b.lang === null) ?? bits[0];
  return own ? own.text.replace(/\s+/g, ' ').trim() : '';
}

/** Text of a heading or frame for a list; `pick` falls back to the other language. */
export const lineOf = (b: Bi, lang: Lang) => pick(b, lang).replace(/\s+/g, ' ').trim();
