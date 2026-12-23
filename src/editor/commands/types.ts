import type { Bi } from '@/engine/types';
import type { EditorEnv } from '../env';
import type { Editor } from '../store';

export type CommandGroup =
  | 'tools' | 'edit' | 'arrange' | 'insert' | 'view' | 'board' | 'export' | 'present' | 'help';

/**
 * A key combination in KeyboardEvent.code terms, so it also works while an
 * Arabic layout is active. `mod` is Ctrl, or Command on a Mac.
 */
export interface Shortcut {
  code: string;
  mod?: boolean;
  shift?: boolean;
  alt?: boolean;
  /** What to print on the key when it is not obvious from the code, like "+" . */
  label?: string;
}

export interface Command {
  id: string;
  group: CommandGroup;
  title: Bi;
  /** Extra words for the palette, in both languages. */
  keywords?: string;
  shortcuts?: Shortcut[];
  /** Hidden from the palette, still bound to its shortcut. */
  quiet?: boolean;
  /** Works while the board is read-only. */
  viewer?: boolean;
  enabled?(editor: Editor, env: EditorEnv): boolean;
  checked?(editor: Editor, env: EditorEnv): boolean;
  run(editor: Editor, env: EditorEnv): void | Promise<void>;
}

/** Panels and dialogs that commands open; the editor UI listens. */
export type Panel =
  | 'palette' | 'search' | 'export' | 'templates' | 'diagram' | 'help' | 'insert' | 'table'
  | 'stamps' | 'outline' | 'settings' | 'replay';
