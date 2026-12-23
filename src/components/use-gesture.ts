'use client';

import { useEffect, useRef, type RefObject } from 'react';

export interface Gesture {
  /** Before the first change of a drag or a colour choice. */
  onStart?: () => void;
  /** After the last one. Lets the editor turn a whole drag into one undo step. */
  onEnd?: () => void;
}

/**
 * Sliders and colour pickers report every step while the pointer moves. The
 * browser's own `change` event, which React hides, marks the end of the movement.
 */
export function useGesture(ref: RefObject<HTMLInputElement | null>, { onStart, onEnd }: Gesture) {
  const calls = useRef({ onStart, onEnd });
  useEffect(() => {
    calls.current = { onStart, onEnd };
  });

  useEffect(() => {
    const input = ref.current;
    if (!input) return;
    let active = false;
    const start = () => {
      if (active) return;
      active = true;
      calls.current.onStart?.();
    };
    const end = () => {
      if (!active) return;
      active = false;
      calls.current.onEnd?.();
    };
    // Capture, so that the start is known before React's own handler runs onChange.
    input.ownerDocument.addEventListener('input', capture, true);
    input.addEventListener('change', end);
    function capture(e: Event) {
      if (e.target === input) start();
    }
    return () => {
      input.ownerDocument.removeEventListener('input', capture, true);
      input.removeEventListener('change', end);
      end();
    };
  }, [ref]);
}
