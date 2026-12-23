'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { Dialog, Spinner, toast } from '@/components';
import { SignForm } from '@/app/login/SignForm';
import { useI18n } from '@/i18n';
import { BOARDS_OBJECT, counted } from '@/site/count';
import { accountState, refreshAccount } from '@/sync/account';
import { claimDeviceBoards } from '@/sync/boards';
import type { SyncHandle } from '@/sync/session';
import s from './board.module.css';

export interface SignInDialogProps {
  boardId: string;
  /** Somebody was signed in here and the session ran out. */
  expired: boolean;
  handle: SyncHandle;
  onClose: () => void;
}

/** Signing in over the board: the drawing stays where it is and is sent afterwards. */
export function SignInDialog({ boardId, expired, handle, onClose }: SignInDialogProps) {
  const { t } = useI18n();
  const router = useRouter();
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const form = useRef<HTMLDivElement>(null);
  // The first control is the link to the other form, but nearly everybody starts by typing.
  useEffect(() => form.current?.querySelector('input')?.focus(), [mode]);

  const done = async () => {
    setBusy(true);
    const before = accountState().account;
    // Boards of guests come along, among them perhaps this one.
    await handle.flush();
    const moved = await claimDeviceBoards().catch(() => 0);
    const { account } = await refreshAccount();
    if (moved) toast(t(`نقلنا ${counted(moved, 'ar', BOARDS_OBJECT)} إلى حسابك`, `Moved ${counted(moved, 'en', BOARDS_OBJECT)} to your account`), { tone: 'ok' });
    // Somebody else signed in, and this board is not theirs.
    if (before && account && before.id !== account.id && handle.state.place === 'account') return router.replace('/boards');
    await handle.flush();
    onClose();
  };

  /** The form links to its own page for the other way in. Here both stay over the board. */
  const stay = (e: MouseEvent) => {
    const link = (e.target as Element).closest('a');
    if (!link) return;
    const url = new URL(link.href);
    const wanted = url.searchParams.get('mode') ?? 'in';
    if (url.pathname !== '/login' || (wanted !== 'in' && wanted !== 'up')) return;
    e.preventDefault();
    e.stopPropagation();
    setMode(wanted);
  };

  const title = mode === 'up' ? t('حساب جديد', 'New account') : expired ? t('سجّل دخولك لتكمل الحفظ', 'Sign in to go on saving') : t('الدخول إلى حسابك', 'Sign in');
  return (
    <Dialog open size="s" onClose={onClose} title={title}>
      {busy ? (
        <div className={s.form} role="status">
          <Spinner size={26} />
          {t('نحفظ لوحتك في حسابك', 'Saving your board to your account')}
        </div>
      ) : (
        <div ref={form} className={s.sign} onClickCapture={stay}>
          <SignForm mode={mode} next={`/d/${boardId}`} email={email} onEmail={setEmail} onDone={() => void done()} />
        </div>
      )}
    </Dialog>
  );
}
