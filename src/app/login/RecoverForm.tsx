'use client';

import Link from 'next/link';
import { useRef, useState, type FormEvent } from 'react';
import { Button, Field, toast } from '@/components';
import { useI18n } from '@/i18n';
import { authClient } from '@/lib/auth-client';
import { ask, askRecovery } from '@/site/ask';
import { authMessage, type AuthFailure } from '@/site/auth-messages';
import { emailProblem, newPasswordProblem } from '@/site/checks';
import { useConfig } from '@/site/config';
import { NewPassword } from '@/site/NewPassword';
import { loginPath } from '@/site/next-path';
import { Alert } from './Alert';
import s from './login.module.css';

export interface RecoverFormProps {
  next: string;
  email: string;
  onEmail: (email: string) => void;
  /** The password is changed; `code` replaces the one that was used. */
  onRecovered: (login: { email: string; password: string; code: string }) => Promise<void>;
}

type Problems = Partial<Record<'email' | 'code' | 'password', string | null>>;

/** Back into an account with the recovery code, or by mail where the server can send it. */
export function RecoverForm({ next, email, onEmail, onRecovered }: RecoverFormProps) {
  const { t, lang } = useI18n();
  const { reset } = useConfig();
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [problems, setProblems] = useState<Problems>({});
  const [failure, setFailure] = useState<AuthFailure | null>(null);
  const [busy, setBusy] = useState<'code' | 'mail' | null>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const codeRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  const clear = (field: keyof Problems) => setProblems((p) => ({ ...p, [field]: null }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const found: Problems = {
      email: emailProblem(email, lang),
      code: code.trim() ? null : t('اكتب رمز الاسترداد.', 'Enter the recovery code.'),
      password: newPasswordProblem(password, lang),
    };
    setProblems(found);
    setFailure(null);
    if (found.email) return emailRef.current?.focus();
    if (found.code) return codeRef.current?.focus();
    if (found.password) return passwordRef.current?.focus();
    setBusy('code');
    const { data, failure } = await askRecovery<{ code: string }>('POST', '/use', { email: email.trim(), code, password });
    if (data) await onRecovered({ email: email.trim(), password, code: data.code });
    setBusy(null);
    setFailure(failure);
  };

  const sendMail = async () => {
    const problem = emailProblem(email, lang);
    setProblems({ email: problem });
    if (problem) return emailRef.current?.focus();
    setBusy('mail');
    setFailure(null);
    const { failure } = await ask((options) => authClient.requestPasswordReset({ email: email.trim(), redirectTo: '/login?mode=reset' }, options));
    setBusy(null);
    if (failure) return setFailure(failure);
    // The same words for every address: this page does not tell who has an account.
    toast(t('إن كان لهذا البريد حساب فستصلك رسالة فيها رابط خلال دقائق.', 'If this address has an account, a message with a link will arrive in a few minutes.'), { tone: 'ok', ms: 12_000 });
  };

  return (
    <>
      <div className={s.head}>
        <h1>{t('استعد حسابك', 'Recover your account')}</h1>
        <p>{t('اكتب رمز الاسترداد الذي حفظته واختر كلمة مرور جديدة.', 'Enter the recovery code you saved and choose a new password.')}</p>
      </div>
      <form method="post" noValidate className={s.form} onSubmit={(e) => void submit(e)}>
        <Field
          ref={emailRef}
          label={t('البريد الإلكتروني', 'Email')}
          type="email"
          id="email"
          name="email"
          autoComplete="username"
          enterKeyHint="next"
          required
          maxLength={320}
          value={email}
          error={problems.email}
          onChange={(e) => {
            onEmail(e.target.value);
            clear('email');
          }}
        />
        <Field
          ref={codeRef}
          label={t('رمز الاسترداد', 'Recovery code')}
          id="recovery-code"
          name="recovery-code"
          dir="ltr"
          autoComplete="off"
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="next"
          required
          maxLength={64}
          value={code}
          error={problems.code}
          hint={t('مثل ABCD-EFGH-2345-JKMN-6789', 'Like ABCD-EFGH-2345-JKMN-6789')}
          onChange={(e) => {
            setCode(e.target.value);
            clear('code');
          }}
        />
        <NewPassword
          ref={passwordRef}
          label={t('كلمة المرور الجديدة', 'New password')}
          value={password}
          error={problems.password}
          onChange={(value) => {
            setPassword(value);
            clear('password');
          }}
        />
        <Alert>{failure && authMessage(failure, lang)}</Alert>
        <Button type="submit" variant="primary" size="l" busy={busy === 'code'}>
          {t('تغيير كلمة المرور', 'Change the password')}
        </Button>
        {reset && (
          <Button size="l" busy={busy === 'mail'} onClick={() => void sendMail()}>
            {t('أرسل لي رابطًا بالبريد', 'Email me a link instead')}
          </Button>
        )}
      </form>
      <p>
        <Link href={loginPath('in', next)}>{t('العودة إلى تسجيل الدخول', 'Back to sign in')}</Link>
      </p>
    </>
  );
}
