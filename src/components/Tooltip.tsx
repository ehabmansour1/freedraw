'use client';

import {
  cloneElement, useCallback, useEffect, useLayoutEffect, useRef, useState,
  type DOMAttributes, type FocusEvent, type PointerEvent, type ReactElement, type ReactNode,
} from 'react';
import { anchorTo, show, type Align, type Side } from './anchor';
import { cx } from './cx';
import { Kbd } from './Kbd';
import layer from './anchor.module.css';
import s from './Tooltip.module.css';

const OPEN_DELAY = 450;
/** Moving along a toolbar shows the next tooltip at once. */
const WARM = 300;
let lastSeen = 0;
const openDelay = () => (Date.now() - lastSeen < WARM ? 0 : OPEN_DELAY);

function createTimer() {
  let id: ReturnType<typeof setTimeout> | undefined;
  return {
    stop: () => clearTimeout(id),
    start(ms: number, run: () => void) {
      clearTimeout(id);
      id = setTimeout(run, ms);
    },
  };
}

export interface TooltipProps {
  text: string;
  /** Like "Mod+S". */
  shortcut?: string;
  side?: Side;
  align?: Align;
  /** Set when the text adds something to the control's own name, so screen readers get it too. */
  describe?: boolean;
  /** One button or link. */
  children: ReactElement<DOMAttributes<HTMLElement> & { 'aria-description'?: string }>;
}

export function Tooltip({ text, shortcut, side = 'bottom', align = 'center', describe, children }: TooltipProps) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [timer] = useState(createTimer);
  const own = children.props;

  useEffect(() => timer.stop, [timer]);

  const leave = () => timer.start(100, () => setAnchor(null));
  const open = (el: HTMLElement) => {
    // An open menu or popover already explains its trigger.
    if (el.getAttribute('aria-expanded') !== 'true') timer.start(openDelay(), () => setAnchor(el));
  };
  const close = useCallback(() => {
    timer.stop();
    setAnchor(null);
  }, [timer]);

  return (
    <>
      {cloneElement(children, {
        'aria-description': describe ? text : own['aria-description'],
        onPointerEnter(e: PointerEvent<HTMLElement>) {
          own.onPointerEnter?.(e);
          if (e.pointerType !== 'touch') open(e.currentTarget);
        },
        onPointerLeave(e: PointerEvent<HTMLElement>) {
          own.onPointerLeave?.(e);
          leave();
        },
        onPointerDown(e: PointerEvent<HTMLElement>) {
          own.onPointerDown?.(e);
          close();
        },
        onFocus(e: FocusEvent<HTMLElement>) {
          own.onFocus?.(e);
          // Focus that comes back from a closed menu or dialog is not a question about the button.
          const back = e.relatedTarget?.closest('[popover], dialog');
          if (!back && e.currentTarget.matches(':focus-visible')) open(e.currentTarget);
        },
        onBlur(e: FocusEvent<HTMLElement>) {
          own.onBlur?.(e);
          close();
        },
      })}
      {anchor && (
        <Tip anchor={anchor} side={side} align={align} onClose={close} onHold={timer.stop} onLeave={leave}>
          {text}
          {shortcut && <Kbd keys={shortcut} className={s.keys} />}
        </Tip>
      )}
    </>
  );
}

interface TipProps {
  anchor: HTMLElement;
  side: Side;
  align: Align;
  onClose: () => void;
  onHold: () => void;
  onLeave: () => void;
  children: ReactNode;
}

function Tip({ anchor, side, align, onClose, onHold, onLeave, children }: TipProps) {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const tip = ref.current!;
    const release = anchorTo(tip, anchor);
    show(tip, anchor);
    // Browsers without popover="hint" treat it as manual, which ignores Escape.
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => {
      lastSeen = Date.now();
      release();
      document.removeEventListener('keydown', onKey);
    };
  }, [anchor, onClose]);

  return (
    <div
      ref={ref}
      popover="hint"
      role="tooltip"
      data-side={side}
      data-align={align}
      className={cx(layer.layer, s.tip)}
      onToggle={(e) => e.newState === 'closed' && onClose()}
      onPointerEnter={onHold}
      onPointerLeave={onLeave}
    >
      {children}
    </div>
  );
}
