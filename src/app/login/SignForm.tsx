'use client';

import { KeyRound } from 'lucide-react';
import Link from 'next/link';
import { useRef, useState, type FormEvent } from 'react';
import { Button, Field } from '@/components';
import { useI18n } from '@/i18n';
import { signIn, signUp } from '@/lib/auth-client';
import { ask } from '@/site/ask';
import { authMessage, isCancelled, type AuthFailure } from '@/site/auth-messages';
import { emailProblem, newPasswordProblem } from '@/site/checks';
import { GoogleButton } from '@/site/GoogleButton';
import { NewPassword } from '@/site/NewPassword';
import { loginPath } from '@/site/next-path';
import { signInWithPasskey, usePasskeyAutofill, usePasskeySupport } from '@/site/passkeys';
import { useConfig } from '@/site/config';
import { Alert } from './Alert';
import s from './login.module.css';

export interface SignFormProps {
  mode: 'in' | 'up';
  next: string;
  /** Kept by the page, so it survives switching between the forms. */
  email: string;
  onEmail: (email: string) => void;
  onDone: () => void;
}

/** Sign in and sign up: one form, because the two only differ in a name and a hint. */
export function SignForm({ mode, next, email, onEmail, onDone }: SignFormProps) {
  const { t, lang } = useI18n();
  const support = usePasskeySupport();
  const { google } = useConfig();
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [problems, setProblems] = useState<{ email?: string | null; password?: string | null }>({});
  const [failure, setFailure] = useState<AuthFailure | null>(null);
  const [busy, setBusy] = useState<'form' | 'passkey' | null>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const up = mode === 'up';

  const checkPassword = () => {
    if (up) return newPasswordProblem(password, lang);
    return password ? null : t('اكتب كلمة المرور.', 'Enter your password.');
  };

  const offerAgain = usePasskeyAutofill(!up, (refused) => (refused ? setFailure(refused) : onDone()));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const found = { email: emailProblem(email, lang), password: checkPassword() };
    setProblems(found);
    setFailure(null);
    if (found.email) return emailRef.current?.focus();
    if (found.password) return passwordRef.current?.focus();
    setBusy('form');
    const login = { email: email.trim(), password };
    const { failure } = await ask((options) => (up ? signUp.email({ ...login, name: name.trim() }, options) : signIn.email(login, options)));
    if (!failure) return onDone();
    setBusy(null);
    setFailure(failure);
  };

  const byPasskey = async () => {
    if (busy) return;
    setBusy('passkey');
    setFailure(null);
    const { failure } = await signInWithPasskey();
    if (!failure) return onDone();
    setBusy(null);
    if (!isCancelled(failure)) setFailure(failure);
    offerAgain();
  };

  const taken = failure?.code?.startsWith('USER_ALREADY_EXISTS');

  return (
    <>
      <div className={s.head}>
        <h1>{up ? t('حساب جديد', 'New account') : t('الدخول إلى حسابك', 'Sign in')}</h1>
        <p>
          {up ? t('لديك حساب؟', 'Have an account?') : t('ليس لديك حساب؟', 'No account yet?')}{' '}
          <Link href={loginPath(up ? 'in' : 'up', next)} replace onClick={() => setFailure(null)}>
            {up ? t('سجّل دخولك', 'Sign in') : t('أنشئ حسابًا', 'Create one')}
          </Link>
        </p>
      </div>

      {/* method: if the script has not loaded yet, the password must not end up in the address. */}
      <form method="post" noValidate className={s.form} onSubmit={(e) => void submit(e)}>
        {up && (
          <Field
            label={t('الاسم (اختياري)', 'Name (optional)')}
            id="name"
            name="name"
            autoComplete="name"
            enterKeyHint="next"
            maxLength={80}
            value={name}
            hint={t('يراه من تشاركهم لوحاتك. إن تركته فارغًا ظهر لهم أول بريدك.', 'People you share boards with see it. If you leave it empty, they see the first part of your email.')}
            onChange={(e) => setName(e.target.value)}
          />
        )}
        <Field
          ref={emailRef}
          label={t('البريد الإلكتروني', 'Email')}
          type="email"
          id="email"
          name="email"
          autoComplete={up ? 'username' : 'username webauthn'}
          enterKeyHint="next"
          required
          maxLength={320}
          value={email}
          error={problems.email}
          onChange={(e) => {
            onEmail(e.target.value);
            setProblems((p) => ({ ...p, email: null }));
          }}
          onBlur={() => email && setProblems((p) => ({ ...p, email: emailProblem(email, lang) }))}
        />
        {up ? (
          <NewPassword
            ref={passwordRef}
            label={t('كلمة المرور', 'Password')}
            value={password}
            error={problems.password}
            onChange={(value) => {
              setPassword(value);
              setProblems((p) => ({ ...p, password: null }));
            }}
            onBlur={() => password && setProblems((p) => ({ ...p, password: checkPassword() }))}
          />
        ) : (
          <>
            <Field
              ref={passwordRef}
              label={t('كلمة المرور', 'Password')}
              type="password"
              id="password"
              name="password"
              autoComplete="current-password"
              enterKeyHint="go"
              required
              value={password}
              error={problems.password}
              onChange={(e) => {
                setPassword(e.target.value);
                setProblems((p) => ({ ...p, password: null }));
              }}
            />
            <Link href={loginPath('recover', next)} className={s.forgot}>
              {t('نسيت كلمة المرور؟', 'Forgot your password?')}
            </Link>
          </>
        )}
        <Alert>
          {failure && (
            <>
              {authMessage(failure, lang)}{' '}
              {taken && (
                <Link href={loginPath('in', next)} replace onClick={() => setFailure(null)}>
                  {t('تسجيل الدخول', 'Sign in')}
                </Link>
              )}
            </>
          )}
        </Alert>
        <Button type="submit" variant="primary" size="l" busy={busy === 'form'}>
          {up ? t('إنشاء الحساب', 'Create account') : t('تسجيل الدخول', 'Sign in')}
        </Button>
      </form>

      {(google || (!up && support.create)) && (
        <>
          <span className={s.or}>{t('أو', 'or')}</span>
          <div className={s.ways}>
            {!up && support.create && (
              <Button size="l" icon={<KeyRound />} busy={busy === 'passkey'} onClick={() => void byPasskey()}>
                {t('الدخول بمفتاح المرور', 'Sign in with a passkey')}
              </Button>
            )}
            <GoogleButton next={next} />
          </div>
        </>
      )}
    </>
  );
}
