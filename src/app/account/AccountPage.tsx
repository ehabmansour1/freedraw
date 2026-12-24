'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button, Island, Spinner } from '@/components';
import { useI18n } from '@/i18n';
import { useSession } from '@/lib/auth-client';
import { Header } from '@/site/Header';
import { loginPath } from '@/site/next-path';
import { usePageTitle } from '@/site/use-page-title';
import { AppsSection } from './AppsSection';
import { DataSection } from './DataSection';
import { DevicesSection } from './DevicesSection';
import { NameSection } from './NameSection';
import { PasskeySection } from './PasskeySection';
import { PasswordSection } from './PasswordSection';
import { RecoverySection } from './RecoverySection';
import s from './account.module.css';

export function AccountPage() {
  const { t } = useI18n();
  usePageTitle(t('حسابي', 'My account'));
  const router = useRouter();
  const { data, isPending, error, refetch } = useSession();
  /** The lists are read again when a new password signed everything else out. */
  const [ended, setEnded] = useState(0);
  // An error only means the server did not answer: no reason to send anyone away.
  const guest = !data && !isPending && !error;
  useEffect(() => {
    if (guest) router.replace(loginPath('in', '/account'));
  }, [guest, router]);

  return (
    <div className={`paper ${s.page}`}>
      <Header />
      <main className={s.sheet}>
        {data ? (
          <>
            <div className={s.head}>
              <h1>{t('حسابي', 'My account')}</h1>
              <p className={s.email}>
                <bdi className="ltr">{data.user.email}</bdi>
              </p>
            </div>
            {/* The key starts the page over when another account signs in. */}
            <Island className={s.island} key={data.user.id}>
              <NameSection name={data.user.name} />
              <PasswordSection onEndedOthers={() => setEnded((n) => n + 1)} />
              <PasskeySection />
              <RecoverySection email={data.user.email} />
              <DevicesSection key={`devices${ended}`} current={data.session.token} />
              <AppsSection key={`apps${ended}`} />
              <DataSection />
            </Island>
          </>
        ) : error && !isPending ? (
          <div className={s.waiting}>
            <p>{t('تعذّر الوصول إلى حسابك. تحقق من اتصالك بالإنترنت.', 'Your account could not be reached. Check the connection.')}</p>
            <Button onClick={() => void refetch()}>{t('إعادة المحاولة', 'Try again')}</Button>
          </div>
        ) : (
          <div className={s.waiting} role="status">
            <Spinner size={30} />
            <span className="sr-only">{t('جارٍ فتح حسابك', 'Opening your account')}</span>
          </div>
        )}
      </main>
    </div>
  );
}
