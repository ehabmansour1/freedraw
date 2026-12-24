import { topModal } from '@/components/modals';
import type { Command, Shortcut } from './commands/types';
import { COMMANDS, runnable } from './commands';
import { matches, readKey, type Pressed } from './commands/shortcuts';
import type { EditorEnv } from './env';
import { isComing, usePanels } from './panels';
import type { Editor } from './store';

/**
 * One listener for every shortcut. It sits on window in the bubble phase, so
 * menus, dialogs and panels, which stop their own keys, never reach it.
 */

/** Keys that a focused control needs for itself. */
const CONTROL_KEYS = new Set(['Enter', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Backspace', 'Delete']);

/** Held keys that repeat a change belong together in one undo step. */
const HOLDS = /^nudge/;

/** Copy, cut and paste arrive as clipboard events, which also carry the content. */
const NATIVE = new Set(['copy', 'cut', 'paste']);

const TYPING = 'input:not([type=checkbox], [type=radio], [type=range], [type=color], [type=button]), textarea, select, [contenteditable]:not([contenteditable=false])';

const byCode = new Map<string, { command: Command; shortcut: Shortcut }[]>();
for (const command of COMMANDS) {
  for (const shortcut of command.shortcuts ?? []) {
    const list = byCode.get(shortcut.code);
    if (list) list.push({ command, shortcut });
    else byCode.set(shortcut.code, [{ command, shortcut }]);
  }
}

/** The command a key press stands for, whether or not it can run now. */
export const commandFor = (p: Pressed): Command | undefined => byCode.get(p.code)?.find((c) => matches(c.shortcut, p))?.command;

/** A board inside another site has no panels, so only looking around has keys there. */
const IN_EMBED = /^(fit|zoom|nudge|board-language)/;

/** Starts listening. Returns the way to stop. */
export function listenForKeys(editor: Editor, env: () => EditorEnv, o: { embed?: boolean } = {}): () => void {
  const mac = /Mac|iPhone|iPad/.test(navigator.platform);
  let holding = false;

  const release = () => {
    if (!holding) return;
    holding = false;
    editor.getState().end();
  };

  const onKeyDown = (e: KeyboardEvent) => {
    // 229 is what a key looks like while an input method is composing.
    if (e.defaultPrevented || e.isComposing || e.keyCode === 229 || topModal()) return;
    const s = editor.getState();
    // The presentation has keys of its own.
    if (s.mode === 'present') return;
    const pressed = readKey(e, mac);
    const command = pressed && commandFor(pressed);
    if (!command || NATIVE.has(command.id) || (o.embed && !IN_EMBED.test(command.id))) return;
    const target = e.target instanceof Element ? e.target : null;
    // Habits of people who are typing: the browser would save the page on Ctrl+S and show its source on Ctrl+U.
    const own = command.id === 'save' || (command.id === 'underline' && s.editing);
    if ((s.editing || target?.closest(TYPING)) && !own) return;
    const plain = !pressed.mod && !pressed.alt;
    if (plain && CONTROL_KEYS.has(pressed.code) && target?.closest('button, a[href], input, summary, [role=menu], [role=dialog]')) return;
    if (command.id === 'escape' && usePanels.getState().open) {
      e.preventDefault();
      return usePanels.getState().hide();
    }
    if (plain && isComing()) return;
    if (!runnable(command, editor, env())) {
      // Ctrl+S or Ctrl+P must not fall through to the browser's own dialog.
      if (pressed.mod && !/^Arrow/.test(pressed.code)) e.preventDefault();
      return;
    }
    e.preventDefault();
    // Holding a letter must not switch tools again and again; moving and zooming may repeat.
    if (e.repeat && command.group !== 'edit' && command.group !== 'view' && command.group !== 'arrange') return;
    if (HOLDS.test(command.id) && !holding) {
      holding = true;
      s.begin();
    } else if (!HOLDS.test(command.id)) release();
    void command.run(editor, env());
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', release);
  window.addEventListener('blur', release);
  return () => {
    release();
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', release);
    window.removeEventListener('blur', release);
  };
}
