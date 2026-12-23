'use client';

import {
  cloneElement, useEffect, useId, useRef, useState,
  type ButtonHTMLAttributes, type ReactElement, type ReactNode, type ToggleEvent,
} from 'react';
import { anchorTo, triggerOf, type Align, type Side } from './anchor';
import { cx } from './cx';
import layer from './anchor.module.css';
import s from './Popover.module.css';

export type TriggerProps = ButtonHTMLAttributes<HTMLButtonElement>;

export interface PopoverProps {
  /** A Button, IconButton or any component that passes its props on to a <button>. */
  trigger: ReactElement<TriggerProps>;
  /** Mounted only while open. The function form can close the popover itself. */
  children: ReactNode | ((close: () => void) => ReactNode);
  /** Accessible name of the panel. */
  label: string;
  side?: Side;
  align?: Align;
  className?: string;
  onOpenChange?: (open: boolean) => void;
}

/** Small panel next to its button. A click outside, Escape or the back gesture closes it. */
export function Popover({ trigger, children, label, side = 'bottom', align = 'start', className, onOpenChange }: PopoverProps) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const release = useRef<(() => void) | null>(null);

  useEffect(() => () => release.current?.(), []);

  const before = (e: ToggleEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    const next = e.newState === 'open';
    release.current?.();
    release.current = null;
    const source = next && triggerOf(e.currentTarget);
    if (source) release.current = anchorTo(e.currentTarget, source);
    setOpen(next);
    onOpenChange?.(next);
  };
  const after = (e: ToggleEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    // Focus moves in, so that keys belong to the panel. React's autoFocus runs too early here: the panel is still hidden.
    if (e.target === el && e.newState === 'open' && !el.contains(document.activeElement)) (el.querySelector<HTMLElement>('[data-autofocus]') ?? el).focus({ preventScroll: true });
  };

  return (
    <>
      {cloneElement(trigger, { popoverTarget: id, 'aria-haspopup': 'dialog', 'aria-expanded': open })}
      <div
        id={id}
        popover="auto"
        role="dialog"
        aria-label={label}
        tabIndex={-1}
        data-side={side}
        data-align={align}
        className={cx(layer.layer, s.panel, className)}
        onBeforeToggle={before}
        onToggle={after}
        // Keys and clicks in here are not meant for the page underneath.
        onKeyDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
      >
        {open && (typeof children === 'function' ? children(() => document.getElementById(id)?.hidePopover()) : children)}
      </div>
    </>
  );
}
