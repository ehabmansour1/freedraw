import type { EditorEnv } from '../env';
import type { Editor } from '../store';
import { ARRANGE_COMMANDS } from './arrange';
import { BOARD_COMMANDS, HELP_COMMANDS, PRESENT_COMMANDS } from './board';
import { EDIT_COMMANDS } from './edit';
import { EXPORT_COMMANDS } from './export';
import { INSERT_COMMANDS } from './insert';
import { PART_COMMANDS } from './parts';
import { TOOL_COMMANDS } from './tools';
import type { Command } from './types';
import { VIEW_COMMANDS } from './view';

export type { Command, CommandGroup, Panel, Shortcut } from './types';
export { formatShortcut } from './shortcuts';

/** Every action of the editor. Menus, the palette, the help sheet and the keyboard all read this list. */
export const COMMANDS: readonly Command[] = [
  ...TOOL_COMMANDS,
  ...EDIT_COMMANDS,
  ...PART_COMMANDS,
  ...ARRANGE_COMMANDS,
  ...INSERT_COMMANDS,
  ...VIEW_COMMANDS,
  ...BOARD_COMMANDS,
  ...EXPORT_COMMANDS,
  ...PRESENT_COMMANDS,
  ...HELP_COMMANDS,
];

const byId = new Map(COMMANDS.map((c) => [c.id, c]));

export function commandById(id: string): Command {
  const command = byId.get(id);
  if (!command) throw new Error(`Unknown command ${id}`);
  return command;
}

/** A command of this board at all: a reader never sees the ones that change it. */
export const offered = (command: Command, editor: Editor, env: EditorEnv) =>
  !!command.viewer || (env.role !== 'view' && editor.getState().mode !== 'view');

/** Can run right now. */
export const runnable = (command: Command, editor: Editor, env: EditorEnv) =>
  offered(command, editor, env) && (command.enabled?.(editor, env) ?? true);

/** Runs a command by id if it can run, and says whether it did. */
export function runCommand(id: string, editor: Editor, env: EditorEnv): boolean {
  const command = commandById(id);
  if (!runnable(command, editor, env)) return false;
  void command.run(editor, env);
  return true;
}
