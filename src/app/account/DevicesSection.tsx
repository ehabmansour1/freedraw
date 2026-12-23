'use client';

import { Monitor, Smartphone } from 'lucide-react';
import { useState } from 'react';
import { Button, toast } from '@/components';
import { formatAgo, useI18n } from '@/i18n';
import { authClient } from '@/lib/auth-client';
import { ask } from '@/site/ask';
import { authMessage, isCancelled } from '@/site/auth-messages';
import { deviceName } from '@/site/device-name';
import { useLoaded } from '@/site/use-loaded';
import { useRecentSignIn } from '@/site/useRecentSignIn';
import { Section } from './Section';
import s from './account.module.css';

const PHONE = /iPhone|Android|iPad/;

/** Where the account is signed in. */
export function DevicesSection({ current }: { current: string }) {
  const { t, lang } = useI18n();
  const recent = useRecentSignIn();
  const list = () => ask((options) => authClient.listSessions({}, options));
  const { answer, reload } = useLoaded(list);
  const [busy, setBusy] = useState<string | null>(null);
  const devices = [...(answer?.data ?? [])].sort((a, b) => Number(b.token === current) - Number(a.token === current) || Number(new Date(b.updatedAt)) - Number(new Date(a.updatedAt)));
  // The list itself is only shown within a day of signing in.
  const locked = answer?.failure?.code === 'SESSION_NOT_FRESH';

  const act = async (id: string, action: () => ReturnType<typeof end>, done: string) => {
    setBusy(id);
    const { failure } = await action();
    setBusy(null);
    if (failure) return void toast(authMessage(failure, lang), { tone: 'error' });
    toast(done);
    reload();
  };
  const end = (token: string) => ask((options) => authClient.revokeSession({ token }, options));
  const endOthers = () => ask((options) => authClient.revokeOtherSessions({}, options));
  const unlock = async () => {
    const { failure } = await recent.run(list);
    if (!failure) reload();
    else if (!isCancelled(failure)) toast(authMessage(failure, lang), { tone: 'error' });
  };
  const signedOut = t('خرج الجهاز من حسابك', 'The device is signed out');

  return (
    <Section title={t('الأجهزة', 'Devices')}>
      {locked && (
        <>
          <p className={s.quiet}>{t('لأمان حسابك نعرض أجهزتك بعد التأكد من هويتك.', 'To keep your account safe, your devices are shown after a check that it is you.')}</p>
          <Button onClick={() => void unlock()}>{t('عرض أجهزتي', 'Show my devices')}</Button>
        </>
      )}
      {answer?.failure && !locked && <p className={s.error}>{authMessage(answer.failure, lang)}</p>}
      {devices.length > 0 && (
        <ul className={s.list}>
          {devices.map((device) => (
            <li key={device.id} className={s.item}>
              {PHONE.test(device.userAgent ?? '') ? <Smartphone aria-hidden="true" /> : <Monitor aria-hidden="true" />}
              <div className={s.what}>
                <strong>{deviceName(device.userAgent, lang)}</strong>
                <span>{device.token === current ? t('هذا الجهاز', 'This device') : `${t('آخر استخدام', 'Last used')} ${formatAgo(Number(new Date(device.updatedAt)), lang)}`}</span>
              </div>
              {device.token !== current && (
                <Button variant="ghost" busy={busy === device.id} onClick={() => void act(device.id, () => end(device.token), signedOut)}>
                  {t('تسجيل خروجه', 'Sign out')}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {devices.length > 2 && (
        <Button busy={busy === 'all'} onClick={() => void act('all', endOthers, t('خرجت بقية أجهزتك من الحساب', 'Your other devices are signed out'))}>
          {t('تسجيل الخروج من بقية الأجهزة', 'Sign out on all other devices')}
        </Button>
      )}
      {recent.dialog}
    </Section>
  );
}
