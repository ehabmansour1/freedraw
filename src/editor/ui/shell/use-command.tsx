'use client';

import type { ReactNode } from 'react';
import { IconButton, type MenuItem, type Side } from '@/components';
import type { Lang } from '@/engine/types';
import { useI18n } from '@/i18n';
import { commandById, formatShortcut, offered, runCommand, runnable, type Command } from '../../commands';
import { useEditor, useEditorApi, useEditorEnv } from '../../context';
import type { EditorEnv } from '../../env';
import type { Editor } from '../../store';
import { CommandIcon, hasIcon } from './icons';

/** The dots say that a dialog follows. They belong in menus, not in the name of a button. */
const nameOf = (command: Command, lang: Lang) => command.title[lang].replace(/…$/, '');

/** A command as a control shows it: its name, its key and whether it can run now. */
export function useCommand(id: string) {
  const editor = useEditorApi();
  const env = useEditorEnv();
  const { lang } = useI18n();
  const command = commandById(id);
  const state = useEditor(() => ({
    offered: offered(command, editor, env),
    enabled: runnable(command, editor, env),
    checked: command.checked?.(editor, env),
  }));
  return {
    ...state,
    label: nameOf(command, lang),
    shortcut: command.shortcuts?.[0] && formatShortcut(command.shortcuts[0]),
    run: () => void runCommand(id, editor, env),
  };
}

interface CommandButtonProps {
  id: string;
  /** Instead of the command's own icon or name. */
  icon?: ReactNode;
  label?: string;
  side?: Side;
  className?: string;
  /** Leaves the button out, instead of greying it out, while the command cannot run. */
  hide?: boolean;
}

/** A command as an icon button with its tooltip. Nothing when this board does not offer it. */
export function CommandButton({ id, icon, label, side, className, hide }: CommandButtonProps) {
  const c = useCommand(id);
  if (!c.offered || (hide && !c.enabled)) return null;
  return (
    <IconButton
      label={label ?? c.label}
      icon={icon ?? <CommandIcon id={id} />}
      shortcut={c.shortcut}
      active={c.checked}
      disabled={!c.enabled}
      side={side}
      className={className}
      onClick={c.run}
    />
  );
}

/**
 * Command ids, '-' for a line between groups, a command under another name, or a
 * submenu. `action` is for a name that says what a click does, such as "Unlock":
 * with a check mark it would read as something that is on.
 */
export type MenuEntry =
  | string
  | { id: string; ar: string; en: string; icon?: ReactNode; items: readonly MenuEntry[] }
  | { id: string; ar: string; en: string; icon?: ReactNode; action?: boolean; items?: undefined };

const LINE: MenuItem = { separator: true };
/** Nobody has keys to press where a finger is the pointer. */
const hasKeys = () => !window.matchMedia('(pointer: coarse)').matches;
const isLine = (it: MenuItem) => 'separator' in it;

/** Turns command ids into menu items and drops what this board does not offer. */
export function menuItems(entries: readonly MenuEntry[], editor: Editor, env: EditorEnv, lang: Lang, o: { hideDisabled?: boolean } = {}): MenuItem[] {
  const items = entries.flatMap((entry): MenuItem[] => {
    if (entry === '-') return [LINE];
    if (typeof entry !== 'string' && entry.items) {
      const inner = menuItems(entry.items, editor, env, lang, o);
      return inner.length ? [{ id: entry.id, label: entry[lang], icon: entry.icon, items: inner }] : [];
    }
    const own = typeof entry === 'string' ? null : entry;
    const id = typeof entry === 'string' ? entry : entry.id;
    const command = commandById(id);
    const enabled = runnable(command, editor, env);
    if (!offered(command, editor, env) || (o.hideDisabled && !enabled)) return [];
    return [{
      id,
      label: (own ?? command.title)[lang],
      icon: own?.icon ?? (hasIcon(id) ? <CommandIcon id={id} /> : undefined),
      shortcut: command.shortcuts?.[0] && hasKeys() ? formatShortcut(command.shortcuts[0]) : undefined,
      danger: /(^|-)delete$/.test(id),
      checked: own?.action ? undefined : command.checked?.(editor, env),
      disabled: !enabled,
      onSelect: () => void runCommand(id, editor, env),
    }];
  });
  // Dropped commands must not leave lines at the ends or next to each other.
  return items.filter((it, i) => !isLine(it) || (i > 0 && i < items.length - 1 && !isLine(items[i - 1])));
}
