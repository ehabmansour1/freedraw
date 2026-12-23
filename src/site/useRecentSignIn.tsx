'use client';

import { KeyRound } from 'lucide-react';
import { useState, type FormEvent, type ReactNode } from 'react';
import { Button, Dialog, Field } from '@/components';
import { useI18n } from '@/i18n';
import { authClient, signIn, useSession } from '@/lib/auth-client';
import { ask, type Answer } from './ask';
import { authMessage, isCancelled, type AuthFailure } from './auth-messages';
import { GoogleButton } from './GoogleButton';
import { signInWithPasskey, usePasskeySupport } from './passkeys';
import s from './useRecentSignIn.module.css';

const OLD_SESSION = new Set(['SESSION_NOT_FRESH', 'SESSION_EXPIRED', 'not_fresh']);

/**
 * The server allows some actions only within a day of signing in, so that a
 * browser somebody left open cannot take over the account. `run` tries the
 * action, asks for the password when that is the reason it was refused, and
 * then tries once more. `dialog` has to be rendered by the page.
 */
export function useRecentSignIn(): { run: <T>(action: () => Promise<Answer<T>>) => Promise<Answer<T>>; dialog: ReactNode } {
  const [waiting, setWaiting] = useState<{ answer: (confirmed: boolean) => void } | null>(null);

  const run = async <T,>(action: () => Promise<Answer<T>>): Promise<Answer<T>> => {
    const first = await action();
    if (!OLD_SESSION.has(first.failure?.code ?? '')) return first;
    const confirmed = await new Promise<boolean>((answer) => setWaiting({ answer }));
    setWaiting(null);
    return confirmed ? action() : { data: null, failure: { code: 'AUTH_CANCELLED' } };
  };

  return { run, dialog: <ConfirmIdentity open={waiting !== null} onAnswer={(confirmed) => waiting?.answer(confirmed)} /> };
}

function ConfirmIdentity({ open, onAnswer }: { open: boolean; onAnswer: (confirmed: boolean) => void }) {
  const { t } = useI18n();
  return (
    <Dialog open={open} onClose={() => onAnswer(false)} size="s" title={t('تأكد أنك صاحب الحساب', 'Confirm it is you')}>
      <ConfirmForm onDone={() => onAnswer(true)} />
    </Dialog>
  );
}

function ConfirmForm({ onDone }: { onDone: () => void }) {
  const { t, lang } = useI18n();
  const { data: session } = useSession();
  const { create: passkeys } = usePasskeySupport();
  const [password, setPassword] = useState('');
  const [failure, setFailure] = useState<AuthFailure | null>(null);
  const [busy, setBusy] = useState(false);
  const email = session?.user.email ?? '';

  const settle = async (answer: Answer<unknown>, old: string | undefined) => {
    setBusy(false);
    if (answer.failure) return setFailure(isCancelled(answer.failure) ? null : answer.failure);
    // Signing in made a second session for this browser; the first would stay in the list of devices.
    if (old) await ask((options) => authClient.revokeSession({ token: old }, options));
    onDone();
  };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    const old = session?.session.token;
    await settle(await ask((options) => signIn.email({ email, password }, options)), old);
  };
  const byPasskey = async () => {
    const old = session?.session.token;
    await settle(await signInWithPasskey(), old);
  };

  return (
    <form method="post" className={s.form} onSubmit={(e) => void submit(e)}>
      <p>{t('مضى وقت على آخر دخول لك من هذا الجهاز. اكتب كلمة المرور لنكمل.', 'It has been a while since you signed in on this device. Enter your password to go on.')}</p>
      {/* Tells password managers which account the password belongs to. */}
      <input type="email" name="email" autoComplete="username" value={email} readOnly hidden />
      <Field
        label={t('كلمة المرور', 'Password')}
        type="password"
        name="password"
        autoComplete="current-password"
        autoFocus
        required
        value={password}
        error={failure && authMessage(failure.code === 'INVALID_EMAIL_OR_PASSWORD' ? { ...failure, code: 'INVALID_PASSWORD' } : failure, lang)}
        onChange={(e) => {
          setPassword(e.target.value);
          setFailure(null);
        }}
      />
      <Button type="submit" variant="primary" size="l" busy={busy}>
        {t('تأكيد', 'Confirm')}
      </Button>
      {passkeys && (
        <Button size="l" icon={<KeyRound />} onClick={() => void byPasskey()}>
          {t('استخدام مفتاح المرور', 'Use a passkey')}
        </Button>
      )}
      <GoogleButton next="/account" />
    </form>
  );
}
