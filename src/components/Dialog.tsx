'use client';

import { X } from 'lucide-react';
import { useId, useLayoutEffect, useRef, type PointerEvent, type ReactNode } from 'react';
import { useI18n } from '@/i18n';
import { cx } from './cx';
import { IconButton } from './IconButton';
import { dropModal, pushModal } from './modals';
import s from './Dialog.module.css';

export interface DialogProps {
  open: boolean;
  /** Escape, the back gesture, a click outside or the close button. */
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  size?: 's' | 'm' | 'l' | 'full';
  /** For questions about losing something. */
  alert?: boolean;
  className?: string;
}

/**
 * Modal dialog, a sheet at the bottom on phones. The content is mounted only
 * while it is open. autoFocus on a control inside works; otherwise the first
 * control gets the focus, and closing gives it back to where it was.
 */
export function Dialog({ open, onClose, title, children, footer, size = 'm', alert, className }: DialogProps) {
  const { t } = useI18n();
  const titleId = useId();
  const pressedOutside = useRef(false);

  const outside = (e: PointerEvent<HTMLDialogElement>) => {
    if (e.target !== e.currentTarget) return false;
    const r = e.currentTarget.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  /** Safari has no closedby. Press and release must both be outside, so selecting text never closes. */
  const byHand = () => !('closedBy' in HTMLDialogElement.prototype);

  return (
    <dialog
      closedby="any"
      role={alert ? 'alertdialog' : undefined}
      aria-labelledby={titleId}
      className={cx(s.dialog, s[size], className)}
      onCancel={(e) => {
        // A file input inside also sends cancel, and it bubbles.
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        onClose();
      }}
      // The browser may close it without asking, for example on a second Escape.
      onClose={(e) => e.target === e.currentTarget && open && !e.currentTarget.open && onClose()}
      onPointerDown={(e) => {
        pressedOutside.current = outside(e);
      }}
      onPointerUp={(e) => {
        if (byHand() && pressedOutside.current && outside(e)) onClose();
      }}
      // Keys and clicks in here are not meant for the page underneath.
      onKeyDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      {open && (
        <>
          <Opener />
          <h1 id={titleId} className={s.title}>
            {title}
          </h1>
          <div className={s.body}>{children}</div>
          {footer && <div className={s.footer}>{footer}</div>}
          {/* Last in the order, so that the first control of the content gets the focus. */}
          <IconButton label={t('إغلاق', 'Close')} icon={<X />} onClick={onClose} className={s.close} />
        </>
      )}
    </dialog>
  );
}

/** Of a radio group only the chosen one, like the Tab key does. */
const CONTROLS = 'a[href], button:enabled, input:enabled:not([type=radio]:not(:checked)), select:enabled, textarea:enabled';

/**
 * Opens the dialog it is in. Being the first child, its effect runs before the
 * siblings get their autoFocus, which React can only apply to visible elements.
 */
function Opener() {
  const ref = useRef<HTMLSpanElement>(null);
  const focused = useRef<Element | null>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!.closest('dialog')!;
    dialog.showModal();
    // Chrome gives the focus to the scrolling body itself when the content is long.
    const first = document.activeElement;
    if (first?.parentElement === dialog) first.querySelector<HTMLElement>(CONTROLS)?.focus({ preventScroll: true });
    // In development React runs effects twice, after autoFocus has done its work.
    if (focused.current instanceof HTMLElement) focused.current.focus();
    pushModal(dialog);
    return () => {
      focused.current = document.activeElement;
      dropModal(dialog);
      dialog.close();
    };
  }, []);
  return <span ref={ref} hidden />;
}
