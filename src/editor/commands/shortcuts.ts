import type { Shortcut } from './types';

/** Letters on the common Arabic (101 and 102 key) keyboard, by physical key. */
const ARABIC: Record<string, string> = {
  KeyQ: 'ض', KeyW: 'ص', KeyE: 'ث', KeyR: 'ق', KeyT: 'ف', KeyY: 'غ', KeyU: 'ع', KeyI: 'ه', KeyO: 'خ', KeyP: 'ح',
  BracketLeft: 'ج', BracketRight: 'د',
  KeyA: 'ش', KeyS: 'س', KeyD: 'ي', KeyF: 'ب', KeyG: 'ل', KeyH: 'ا', KeyJ: 'ت', KeyK: 'ن', KeyL: 'م',
  KeyZ: 'ئ', KeyX: 'ء', KeyC: 'ؤ', KeyV: 'ر', KeyB: 'لا', KeyN: 'ى', KeyM: 'ة',
  Slash: '؟',
};

const NAMES: Record<string, string> = {
  Escape: 'Esc', Space: 'Space', Enter: 'Enter', Delete: 'Delete', Backspace: 'Backspace', Tab: 'Tab',
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
  BracketLeft: '[', BracketRight: ']', Minus: '-', Equal: 'Plus', Comma: ',', Period: '.', Slash: '/',
};

/**
 * A shortcut the way <Kbd>, IconButton and Menu print it: "Mod+Shift+Z". They
 * show Ctrl or ⌘ and always left to right. `arabic` adds the letter of the same
 * key on an Arabic keyboard, for the help sheet: "R / ق".
 */
export function formatShortcut(s: Shortcut, o: { arabic?: boolean } = {}): string {
  const key = s.label ?? NAMES[s.code] ?? s.code.replace(/^(Key|Digit)/, '');
  // A label such as "?" already includes the Shift it takes to type it.
  const held = [s.mod && 'Mod', s.alt && 'Alt', s.shift && !s.label && 'Shift'].filter(Boolean);
  const text = [...held, key].join('+');
  const letter = o.arabic && ARABIC[s.code];
  return letter ? `${text} / ${letter}` : text;
}

/** What was pressed, in the terms of Shortcut. */
export type Pressed = Required<Omit<Shortcut, 'label'>>;

type KeyLike = Pick<KeyboardEvent, 'key' | 'code' | 'shiftKey' | 'altKey' | 'ctrlKey' | 'metaKey'>;

/** Signs that sit on different keys around the world; the sign counts, not its place. */
const SIGNS: Record<string, { code: string; shift: boolean }> = {
  '+': { code: 'Equal', shift: false },
  '=': { code: 'Equal', shift: false },
  '-': { code: 'Minus', shift: false },
  '?': { code: 'Slash', shift: true },
  '؟': { code: 'Slash', shift: true },
};

/**
 * Reads a key press for any keyboard. A Latin letter counts by what it types,
 * which is right on AZERTY and Dvorak. With an Arabic layout the R key types ق,
 * so then the place of the key counts. Returns null for keys held together with
 * the modifier that belongs to the system (Windows key, Control on a Mac).
 */
export function readKey(e: KeyLike, mac: boolean): Pressed | null {
  if (mac ? e.ctrlKey : e.metaKey) return null;
  const held = { mod: mac ? e.metaKey : e.ctrlKey, alt: e.altKey };
  if (/^[a-z]$/i.test(e.key)) return { ...held, code: `Key${e.key.toUpperCase()}`, shift: e.shiftKey };
  // On AZERTY digits need Shift, and the number pad has codes of its own.
  if (/^[0-9]$/.test(e.key)) return { ...held, code: `Digit${e.key}`, shift: false };
  if (Object.hasOwn(SIGNS, e.key)) return { ...held, ...SIGNS[e.key] };
  return { ...held, code: e.code === 'NumpadEnter' ? 'Enter' : e.code, shift: e.shiftKey };
}

export const matches = (s: Shortcut, p: Pressed) =>
  s.code === p.code && !!s.mod === p.mod && !!s.shift === p.shift && !!s.alt === p.alt;
