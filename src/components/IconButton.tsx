'use client';

import type { ComponentPropsWithRef, ReactNode } from 'react';
import type { Side } from './anchor';
import { cx } from './cx';
import { Tooltip } from './Tooltip';
import s from './IconButton.module.css';

export interface IconButtonProps extends Omit<ComponentPropsWithRef<'button'>, 'aria-label' | 'title' | 'children'> {
  /** Accessible name, also the tooltip. */
  label: string;
  icon: ReactNode;
  /** Like "Mod+Z". Shown in the tooltip; the caller handles the key. */
  shortcut?: string;
  /** Leave undefined for ordinary buttons; true or false makes it a toggle. */
  active?: boolean;
  /** Side of the tooltip. */
  side?: Side;
}

/** aria-keyshortcuts wants its own spelling, with Control and Meta. */
const ariaKeys = (keys: string) => `${keys.replace('Mod', 'Control')} ${keys.replace('Mod', 'Meta')}`;

export function IconButton({ label, icon, shortcut, active, side, className, type = 'button', ...rest }: IconButtonProps) {
  return (
    <Tooltip text={label} shortcut={shortcut} side={side}>
      <button
        type={type}
        aria-label={label}
        aria-pressed={active}
        aria-keyshortcuts={shortcut && (shortcut.includes('Mod') ? ariaKeys(shortcut) : shortcut)}
        className={cx(s.button, className)}
        {...rest}
      >
        {icon}
      </button>
    </Tooltip>
  );
}
