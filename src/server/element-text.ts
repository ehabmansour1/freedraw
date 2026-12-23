import type { Bi, El } from '@/engine/types';

const both = (...fields: Bi[]) => fields.flatMap((b) => [b.ar, b.en]);

function words(el: El): string[] {
  switch (el.type) {
    case 'shape':
      return both(el.title, el.body, ...(el.badge ? [el.badge.text] : []));
    case 'note':
      return [...both(el.title, el.body), el.tag];
    case 'text':
      return both(el.text);
    case 'line':
      return both(el.label);
    case 'frame':
      return both(el.title);
    case 'image':
      return both(el.alt);
    case 'timeline':
      return both(el.title, ...el.items.flatMap((item) => [item.title, item.body]));
    case 'table':
      return both(...el.cells.flat());
    case 'pen':
    case 'legend':
      return [];
  }
}

/** Everything a person can read on an element, in both languages, for the board search. */
export const elementText = (el: El): string => words(el).filter(Boolean).join(' ');
