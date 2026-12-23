'use client';

import { LifeBuoy } from 'lucide-react';
import { useState } from 'react';
import { Button, toast } from '@/components';
import { formatDate, useI18n } from '@/i18n';
import { authMessage } from '@/site/auth-messages';
import { RecoveryCode } from '@/site/RecoveryCode';
import { useRecovery } from '@/site/use-recovery';
import { Section } from './Section';
import s from './account.module.css';

export function RecoverySection({ email }: { email: string }) {
  const { t, lang } = useI18n();
  const recovery = useRecovery();
  const [busy, setBusy] = useState(false);
  const since = recovery.state?.createdAt;

  const make = async () => {
    setBusy(true);
    const failure = await recovery.make();
    setBusy(false);
    if (failure) toast(authMessage(failure, lang), { tone: 'error' });
  };

  return (
    <Section title={t('رمز الاسترداد', 'Recovery code')}>
      <p className={s.quiet}>
        {since
          ? t(
              `أنشأت رمزك في ${formatDate(since, lang)}. الرمز الجديد يوقف القديم.`,
              `You made your code on ${formatDate(since, lang)}. A new code stops the old one.`,
            )
          : t(
              'رمز تحتفظ به خارج الموقع، ويعيدك إلى حسابك إن نسيت كلمة المرور.',
              'A code you keep outside this site. It brings you back in if you forget your password.',
            )}
      </p>
      <Button icon={<LifeBuoy />} busy={busy} onClick={() => void make()}>
        {since ? t('إنشاء رمز جديد', 'Make a new code') : t('إنشاء رمز الاسترداد', 'Make a recovery code')}
      </Button>
      <RecoveryCode code={recovery.code} email={email} onDone={recovery.done} />
      {recovery.dialog}
    </Section>
  );
}
