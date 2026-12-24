'use client';

import { useRef, useState, type FormEvent } from 'react';
import { Button, Field, LinkButton, Switch, toast } from '@/components';
import { useI18n } from '@/i18n';
import { authClient } from '@/lib/auth-client';
import { ask } from '@/site/ask';
import { authMessage, type AuthFailure } from '@/site/auth-messages';
import { newPasswordProblem } from '@/site/checks';
import { NewPassword } from '@/site/NewPassword';
import { loginPath } from '@/site/next-path';
import { useLoaded } from '@/site/use-loaded';
import { Section } from './Section';
import s from './account.module.css';

/** `onEndedOthers`: other devices and apps were signed out as well. */
export function PasswordSection({ onEndedOthers }: { onEndedOthers: () => void }) {
  const { t } = useI18n();
  const { answer } = useLoaded(() => ask((options) => authClient.listAccounts({}, options)));
  const [open, setOpen] = useState(false);
  // Until the answer comes, assume the usual case.
  const has = !answer?.data || answer.data.some((account) => account.providerId === 'credential');

  return (
    <Section title={t('كلمة المرور', 'Password')}>
      {!has ? (
        <>
          <p className={s.quiet}>
            {t(
              'تدخل بحساب Google ولم تختر كلمة مرور بعد. إن أردت واحدة فأنشئ رمز استرداد أدناه، ثم استخدمه لاختيارها.',
              'You sign in with Google and have no password yet. To get one, make a recovery code below and use it to choose a password.',
            )}
          </p>
          <LinkButton href={loginPath('recover')}>{t('اختيار كلمة مرور بالرمز', 'Choose a password with the code')}</LinkButton>
        </>
      ) : open ? (
        <ChangeForm onClose={() => setOpen(false)} onEndedOthers={onEndedOthers} />
      ) : (
        <Button onClick={() => setOpen(true)}>{t('تغيير كلمة المرور', 'Change the password')}</Button>
      )}
    </Section>
  );
}

function ChangeForm({ onClose, onEndedOthers }: { onClose: () => void; onEndedOthers: () => void }) {
  const { t, lang } = useI18n();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [everywhere, setEverywhere] = useState(true);
  const [problem, setProblem] = useState<string | null>(null);
  const [failure, setFailure] = useState<AuthFailure | null>(null);
  const [busy, setBusy] = useState(false);
  const currentRef = useRef<HTMLInputElement>(null);
  const nextRef = useRef<HTMLInputElement>(null);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!current) return currentRef.current?.focus();
    const found = newPasswordProblem(next, lang);
    setProblem(found);
    if (found) return nextRef.current?.focus();
    setBusy(true);
    const { failure } = await ask((options) => authClient.changePassword({ currentPassword: current, newPassword: next, revokeOtherSessions: everywhere }, options));
    setBusy(false);
    setFailure(failure);
    if (failure) return currentRef.current?.focus();
    toast(t('تغيّرت كلمة المرور', 'Password changed'), { tone: 'ok' });
    if (everywhere) onEndedOthers();
    onClose();
  };

  return (
    <form method="post" noValidate className={s.form} onSubmit={(e) => void save(e)}>
      <Field
        ref={currentRef}
        label={t('كلمة المرور الحالية', 'Current password')}
        type="password"
        name="current-password"
        autoComplete="current-password"
        autoFocus
        required
        value={current}
        error={failure && authMessage(failure, lang)}
        onChange={(e) => {
          setCurrent(e.target.value);
          setFailure(null);
        }}
      />
      <NewPassword
        ref={nextRef}
        label={t('كلمة المرور الجديدة', 'New password')}
        value={next}
        error={problem}
        onChange={(value) => {
          setNext(value);
          setProblem(null);
        }}
      />
      <Switch
        label={t('تسجيل الخروج من بقية أجهزتي', 'Sign out on my other devices')}
        hint={t('يفصل المساعدات الذكية أيضًا.', 'This also disconnects AI assistants.')}
        checked={everywhere}
        onChange={setEverywhere}
      />
      <div className={s.row}>
        <Button type="submit" variant="primary" busy={busy}>
          {t('حفظ كلمة المرور', 'Save the password')}
        </Button>
        <Button variant="ghost" onClick={onClose}>
          {t('إلغاء', 'Cancel')}
        </Button>
      </div>
    </form>
  );
}
