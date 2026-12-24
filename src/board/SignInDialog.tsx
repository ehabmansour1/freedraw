'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { Dialog, Spinner } from '@/components';
import { SignForm } from '@/app/login/SignForm';
import { useI18n } from '@/i18n';
import { accountState, refreshAccount } from '@/sync/account';
import type { SyncHandle } from '@/sync/session';
import { welcomeBoards } from './guest-boards';
import s from './board.module.css';

export interface SignInDialogProps {
  boardId: string;
  /** Somebody was signed in here and the session ran out. */
  expired: boolean;
  handle: SyncHandle;
  /** Signed in, and the board is where it belongs. */
  onDone: () => void;
  onClose: () => void;
}

/** Signing in over the board: the drawing stays where it is and is sent afterwards. */
export function SignInDialog({ boardId, expired, handle, onDone, onClose }: SignInDialogProps) {
  const i18n = useI18n();
  const { t } = i18n;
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
    await handle.flush();
    const { account } = await refreshAccount();
    // Whoever signs in from a guest board wants this one in the account, whatever else was drawn here.
    await welcomeBoards(i18n, { isNew: mode === 'up', meant: handle.state.place === 'device' ? boardId : undefined });
    // Somebody else signed in, and this board is not theirs.
    if (before && account && before.id !== account.id && handle.state.place === 'account') return router.replace('/boards');
    await handle.flush();
    onDone();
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
