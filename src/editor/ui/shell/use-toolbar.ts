'use client';

import { useEffect, useRef, type FocusEvent, type KeyboardEvent, type RefObject } from 'react';
import { stepOf } from '@/components/roving';

/** Panels that open from a button of the bar have keys of their own. */
const inside = (bar: Element, el: Element) => el.closest('[popover]') === bar.closest('[popover]');

const buttonsOf = (bar: HTMLElement) =>
  [...bar.querySelectorAll<HTMLButtonElement>('button')].filter((b) => !b.disabled && inside(bar, b) && b.offsetParent !== null);

/**
 * Makes a row of buttons one stop for the Tab key; the arrow keys move inside
 * it. Tab indexes are set on the elements, because the buttons come from many
 * components that know nothing about each other.
 */
export function useToolbar<T extends HTMLElement>(axis: 'row' | 'both' = 'row'): {
  ref: RefObject<T | null>;
  onKeyDown: (e: KeyboardEvent<HTMLElement>) => void;
  onFocus: (e: FocusEvent<HTMLElement>) => void;
} {
  const ref = useRef<T>(null);

  const stopAt = (bar: HTMLElement, at: Element | null) => {
    const list = buttonsOf(bar);
    const stop = list.find((b) => b === at) ?? list.find((b) => b.ariaPressed === 'true') ?? list[0];
    for (const b of list) b.tabIndex = b === stop ? 0 : -1;
  };

  // After every render: buttons come, go and become available.
  useEffect(() => {
    if (ref.current) stopAt(ref.current, document.activeElement);
  });

  return {
    ref,
    onFocus: (e) => stopAt(e.currentTarget, e.target),
    onKeyDown(e) {
      if (!inside(e.currentTarget, e.target as Element)) return;
      const list = buttonsOf(e.currentTarget);
      const next = stepOf(e, list.indexOf(e.target as HTMLButtonElement), list.length, axis);
      if (next < 0) return;
      e.preventDefault();
      e.stopPropagation();
      list[next].focus();
    },
  };
}
