'use client';

import { cloneElement, useId, useState, type KeyboardEvent, type MouseEvent, type ReactElement } from 'react';
import { triggerOf, type Align, type Side } from './anchor';
import { entering, isOpen } from './menu-focus';
import { MenuPanel, type MenuItem } from './MenuPanel';
import type { TriggerProps } from './Popover';

export interface MenuProps {
  /** A Button, IconButton or any component that passes its props on to a <button>. */
  trigger: ReactElement<TriggerProps>;
  items: MenuItem[];
  /** Name of the menu; by default the name of its button. */
  label?: string;
  side?: Side;
  align?: Align;
  onOpenChange?: (open: boolean) => void;
}

/** Button with a menu of commands. Arrow keys, Home, End and typing move between items. */
export function Menu({ trigger, items, label, side = 'bottom', align = 'start', onOpenChange }: MenuProps) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const own = trigger.props;
  const buttonId = own.id ?? `${id}-button`;
  const panel = () => document.getElementById(id)!;

  return (
    <>
      {cloneElement(trigger, {
        id: buttonId,
        popoverTarget: id,
        'aria-haspopup': 'menu',
        'aria-expanded': open,
        onClick(e: MouseEvent<HTMLButtonElement>) {
          own.onClick?.(e);
          // detail is 0 for Enter and Space: keyboard users land on the first item.
          if (e.detail === 0 && !isOpen(panel())) entering.add(panel());
        },
        onKeyDown(e: KeyboardEvent<HTMLButtonElement>) {
          own.onKeyDown?.(e);
          if (e.key !== 'ArrowDown' || open) return;
          e.preventDefault();
          e.stopPropagation();
          e.currentTarget.click();
        },
      })}
      <MenuPanel
        id={id}
        items={items}
        popover="auto"
        side={side}
        align={align}
        label={label}
        labelledBy={buttonId}
        closeAll={() => {
          const el = panel();
          // Not when the focus has already moved on to something else.
          if (el.contains(document.activeElement)) triggerOf(el)?.focus({ preventScroll: true });
          el.hidePopover();
        }}
        onOpenChange={(next) => {
          setOpen(next);
          onOpenChange?.(next);
        }}
      />
    </>
  );
}
