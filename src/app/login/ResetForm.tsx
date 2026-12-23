'use client';

import Link from 'next/link';
import { useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components';
import { useI18n } from '@/i18n';
import { authClient } from '@/lib/auth-client';
import { ask } from '@/site/ask';
import { authMessage, type AuthFailure } from '@/site/auth-messages';
import { newPasswordProblem } from '@/site/checks';
import { NewPassword } from '@/site/NewPassword';
import { loginPath } from '@/site/next-path';
import { Alert } from './Alert';
import s from './login.module.css';

/** The page behind the link of a reset mail. An old link arrives without a token. */
export function ResetForm({ token, onDone }: { token: string | null; onDone: () => void }) {
  const { t, lang } = useI18n();
  const [password, setPassword] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [failure, setFailure] = useState<AuthFailure | null>(token ? null : { code: 'INVALID_TOKEN', status: 400 });
  const [busy, setBusy] = useState(false);
  const field = useRef<HTMLInputElement>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || !token) return;
    const found = newPasswordProblem(password, lang);
    setProblem(found);
    if (found) return field.current?.focus();
    setBusy(true);
    const { failure } = await ask((options) => authClient.resetPassword({ newPassword: password, token }, options));
    setBusy(false);
    if (failure) setFailure(failure);
    else onDone();
  };

  return (
    <>
      <div className={s.head}>
        <h1>{t('كلمة مرور جديدة', 'New password')}</h1>
        <p>{t('ستخرج كل أجهزتك من الحساب، ثم تدخل بكلمة المرور الجديدة.', 'All your devices will be signed out, then you sign in with the new password.')}</p>
      </div>
      <form method="post" noValidate className={s.form} onSubmit={(e) => void submit(e)}>
        {token && (
          <NewPassword
            ref={field}
            label={t('كلمة المرور الجديدة', 'New password')}
            value={password}
            error={problem}
            onChange={(value) => {
              setPassword(value);
              setProblem(null);
            }}
          />
        )}
        <Alert>{failure && authMessage(failure, lang)}</Alert>
        {token && (
          <Button type="submit" variant="primary" size="l" busy={busy}>
            {t('حفظ كلمة المرور', 'Save the password')}
          </Button>
        )}
      </form>
      <p>
        <Link href={loginPath('recover')}>{t('طلب رابط جديد', 'Ask for a new link')}</Link>
      </p>
    </>
  );
}
