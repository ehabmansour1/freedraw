'use client';

import { CircleCheck, Info, TriangleAlert, X } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { useI18n } from '@/i18n';
import { useTheme } from '@/lib/theme';
import { Button } from './Button';
import { cx } from './cx';
import { Dialog } from './Dialog';
import { onModals, topModal } from './modals';
import { dismiss, messages, type Toast, type Tone } from './toast';
import s from './Toaster.module.css';

const ICON: Record<Tone, typeof Info> = { info: Info, ok: CircleCheck, error: TriangleAlert };
const TIME = 4500;
const TIME_WITH_ACTION = 9000;

const never = () => () => {};

/** Mount once, near the root. Shows the messages of toast() and the questions of confirmDialog(). */
export function Toaster() {
  const { toasts, questions } = useSyncExternalStore(messages.subscribe, messages.get, messages.server);
  const modal = useSyncExternalStore(onModals, topModal, () => null);
  const client = useSyncExternalStore(never, () => true, () => false);
  // Keeps the page in step with the system theme, also on pages that never ask for it.
  useTheme();

  return (
    <>
      {client && createPortal(<Stack toasts={toasts} />, modal ?? document.body)}
      <Questions questions={questions} />
    </>
  );
}

function Questions({ questions }: { questions: ReturnType<typeof messages.get>['questions'] }) {
  const { t } = useI18n();
  const q = questions[0];
  if (!q) return null;
  return (
    <Dialog
      key={q.id}
      open
      alert
      size="s"
      title={q.title}
      onClose={() => q.answer(false)}
      footer={
        <>
          <Button autoFocus={q.danger || q.careful} onClick={() => q.answer(false)}>
            {q.cancel ?? t('إلغاء', 'Cancel')}
          </Button>
          <Button variant={q.danger ? 'danger' : 'primary'} autoFocus={!q.danger && !q.careful} onClick={() => q.answer(true)}>
            {q.confirm}
          </Button>
        </>
      }
    >
      <p className={s.question}>{q.text}</p>
    </Dialog>
  );
}

function Stack({ toasts }: { toasts: readonly Toast[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const any = toasts.length > 0;
  const latest = toasts.at(-1);

  // The top layer keeps messages above menus and above a full-screen presentation.
  useLayoutEffect(() => {
    const el = ref.current;
    // A message that comes while its dialog closes is still inside it, and the dialog has left the
    // page already. The next moment it moves to the page, which makes this component anew.
    if (!any || !el?.isConnected) return;
    el.showPopover();
    return () => el.hidePopover();
  }, [any]);

  return (
    <>
      <div className="sr-only" role="status" aria-live="polite">
        {latest?.message}
      </div>
      <div ref={ref} popover="manual" className={s.stack}>
        {toasts.map((x) => (
          <Item key={x.id} toast={x} />
        ))}
      </div>
    </>
  );
}

function Item({ toast: { id, message, action, tone = 'info', ms } }: { toast: Toast }) {
  const { t } = useI18n();
  const [held, setHeld] = useState(false);
  const time = ms ?? (action ? TIME_WITH_ACTION : TIME);
  const Icon = ICON[tone];

  useEffect(() => {
    if (tone === 'error' || held) return;
    const timer = setTimeout(() => dismiss(id), time);
    return () => clearTimeout(timer);
  }, [id, tone, held, time]);

  return (
    <div
      className={cx(s.toast, s[tone])}
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
    >
      <Icon className={s.icon} aria-hidden="true" />
      <span className={s.message} dir="auto">
        {message}
      </span>
      {action && (
        <button
          type="button"
          className={s.action}
          onClick={() => {
            dismiss(id);
            action.run();
          }}
        >
          {action.label}
        </button>
      )}
      <button type="button" className={s.dismiss} aria-label={t('إخفاء', 'Dismiss')} onClick={() => dismiss(id)}>
        <X aria-hidden="true" />
      </button>
    </div>
  );
}
