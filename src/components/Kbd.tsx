'use client';

import { useSyncExternalStore } from 'react';
import { cx } from './cx';
import s from './Kbd.module.css';

const never = () => () => {};
const isMac = () => /Mac|iPhone|iPad/.test(navigator.platform);

const MAC: Record<string, string> = { Mod: '⌘', Ctrl: '⌃', Alt: '⌥', Shift: '⇧', Enter: '↵', Backspace: '⌫' };

/**
 * A shortcut such as "Mod+Shift+Z". Mod is Command on a Mac and Ctrl elsewhere.
 * Always left to right, also inside Arabic text.
 */
export function Kbd({ keys, className }: { keys: string; className?: string }) {
  const mac = useSyncExternalStore(never, isMac, () => false);
  // "+" separates the keys, so the plus key itself is what follows a last "+".
  const parts = keys.replace(/\+\+$/, '+Plus').split('+').map((k) => (k === 'Plus' ? '+' : k));
  const text = mac ? parts.map((k) => MAC[k] ?? k).join('') : parts.map((k) => (k === 'Mod' ? 'Ctrl' : k)).join('+');
  return (
    <kbd className={cx(s.kbd, className)} dir="ltr">
      {text}
    </kbd>
  );
}
