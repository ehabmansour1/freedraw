import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';

const REST = 3000;

/**
 * True for three seconds after the last movement or key. `hold` keeps the
 * controls, for example while a menu of theirs is open.
 */
export function useAwake(root: RefObject<HTMLElement | null>, hold: boolean): { awake: boolean; toggle: () => void } {
  const [awake, setAwake] = useState(true);
  const timer = useRef(0);

  const wake = useCallback(() => {
    setAwake(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      // Somebody who walks through the buttons with Tab must not lose them.
      const focused = document.activeElement;
      if (focused?.matches(':focus-visible') && focused.closest('[role=toolbar]') && root.current?.contains(focused)) return;
      setAwake(false);
    }, REST);
  }, [root]);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      // A finger on the slide turns pages; only a press shows the controls.
      if (e.pointerType === 'mouse') wake();
    };
    timer.current = window.setTimeout(() => setAwake(false), REST);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('keydown', wake, true);
    window.addEventListener('focusin', wake);
    return () => {
      window.clearTimeout(timer.current);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('keydown', wake, true);
      window.removeEventListener('focusin', wake);
    };
  }, [wake]);

  const toggle = () => {
    if (!awake) return wake();
    window.clearTimeout(timer.current);
    setAwake(false);
  };
  return { awake: awake || hold, toggle };
}
