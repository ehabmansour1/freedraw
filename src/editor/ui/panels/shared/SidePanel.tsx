'use client';

import { X } from 'lucide-react';
import { useId, useLayoutEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { cx, IconButton, Island } from '@/components';
import { useI18n } from '@/i18n';
import s from './SidePanel.module.css';

export interface SidePanelProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
  /** Phones: a sheet at the bottom, or at the top when typing needs the keyboard below. */
  phone?: 'bottom' | 'top';
  className?: string;
}

/**
 * Panel beside the board that leaves the board usable: search, slides, stamps.
 * It takes the focus when it opens, gives it back when it closes, and Escape
 * closes it from inside the panel or from the board.
 */
export function SidePanel({ title, onClose, children, phone = 'bottom', className }: SidePanelProps) {
  const { t } = useI18n();
  const titleId = useId();
  const root = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    const panel = root.current!;
    const before = document.activeElement;
    if (!panel.contains(before)) {
      // The close button comes first in the document, but nobody opens a panel to press it.
      const first = panel.querySelector<HTMLElement>('[data-autofocus]') ?? panel.querySelector<HTMLElement>('header ~ * :is(input, button):enabled');
      (first ?? panel).focus({ preventScroll: true });
    }
    return () => {
      const inside = panel.contains(document.activeElement) || document.activeElement === document.body;
      if (inside && before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true });
    };
  }, []);

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && !e.nativeEvent.isComposing) {
      e.stopPropagation();
      onClose();
    } else if (!e.ctrlKey && !e.metaKey) {
      // Undo and the like still reach the board; letters and arrows belong to the panel.
      e.stopPropagation();
    }
  };

  return (
    <Island
      as="section"
      ref={root}
      role="dialog"
      aria-labelledby={titleId}
      tabIndex={-1}
      className={cx(s.panel, phone === 'top' && s.top, className)}
      onKeyDown={onKeyDown}
    >
      <header className={s.header}>
        <h2 id={titleId}>{title}</h2>
        <IconButton label={t('إغلاق', 'Close')} icon={<X />} onClick={onClose} side="bottom" />
      </header>
      {children}
    </Island>
  );
}
