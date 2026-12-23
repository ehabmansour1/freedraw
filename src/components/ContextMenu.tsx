'use client';

import { useEffect, useId, useLayoutEffect, useRef } from 'react';
import { show } from './anchor';
import { MenuPanel, type MenuItem } from './MenuPanel';
import s from './Menu.module.css';

export interface ContextMenuProps {
  /** Viewport coordinates of the pointer, or null while closed. */
  at: { x: number; y: number } | null;
  items: MenuItem[];
  onClose: () => void;
  label: string;
}

/** Menu at the pointer. The caller handles the contextmenu event and passes the place. */
export function ContextMenu({ at, ...rest }: ContextMenuProps) {
  return at && <Opened key={`${at.x},${at.y}`} at={at} {...rest} />;
}

function Opened({ at, items, onClose, label }: ContextMenuProps & { at: { x: number; y: number } }) {
  const id = useId();
  const point = useRef<HTMLSpanElement>(null);
  const close = useRef(onClose);
  const before = useRef<HTMLElement | null>(null);
  useEffect(() => {
    close.current = onClose;
  });

  useLayoutEffect(() => {
    const panel = document.getElementById(id)!;
    before.current ??= document.activeElement as HTMLElement | null;
    show(panel, point.current!);
    panel.focus({ preventScroll: true });

    /*
     * Not an auto popover: a long press or a Mac right-click opens the menu
     * while the button is still down, and letting go would dismiss it.
     */
    const outside = (e: Event) => {
      if (!(e.target instanceof Node && panel.contains(e.target))) close.current();
    };
    const away = () => close.current();
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('wheel', outside, { capture: true, passive: true });
    window.addEventListener('blur', away);
    window.addEventListener('resize', away);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('wheel', outside, true);
      window.removeEventListener('blur', away);
      window.removeEventListener('resize', away);
      const had = panel.contains(document.activeElement);
      // Later, because effects also run twice in development: the menu would close itself on losing the focus.
      queueMicrotask(() => {
        if (had && !panel.isConnected && document.activeElement === document.body) before.current?.focus({ preventScroll: true });
      });
    };
  }, [id]);

  return (
    <>
      <span ref={point} className={s.point} style={{ left: at.x, top: at.y }} />
      <MenuPanel
        id={id}
        items={items}
        popover="manual"
        side="bottom"
        align="start"
        label={label}
        anchor={() => point.current}
        closeAll={onClose}
        onOpenChange={(open) => !open && onClose()}
      />
    </>
  );
}
