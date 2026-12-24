'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { LoginFrame } from '@/app/login/LoginFrame';
import s from '@/app/login/login.module.css';
import { Button, Spinner } from '@/components';
import { useI18n } from '@/i18n';
import { useSession } from '@/lib/auth-client';
import { loginPath } from '@/site/next-path';
import { askAgain } from '../request';

const LAST = 'fd-connect-start';
/** Coming back here sooner means that the sign-in service does not see the account that this page sees. */
const TOO_SOON = 5_000;

function wasJustHere(): boolean {
  const last = Number(sessionStorage.getItem(LAST));
  sessionStorage.setItem(LAST, String(Date.now()));
  return Date.now() - last < TOO_SOON;
}

/**
 * Where the sign-in service sends people who have to sign in before they can
 * allow an AI app. They sign in as always and come back here with an account.
 */
export function StartPage() {
  const { t } = useI18n();
  const router = useRouter();
  const query = useSearchParams();
  const { data, isPending, error, refetch } = useSession();
  const [stuck, setStuck] = useState(false);
  const signedIn = Boolean(data);
  const guest = !data && !isPending && !error;

  useEffect(() => {
    if (guest) router.replace(loginPath('in', `/connect/start?${query}`));
    if (!signedIn) return;
    // A moment later, so that an effect that runs twice counts as one visit.
    const timer = setTimeout(() => {
      if (wasJustHere()) setStuck(true);
      else location.replace(askAgain(query));
    });
    return () => clearTimeout(timer);
  }, [guest, signedIn, router, query]);

  const failed = stuck || (error && !isPending);
  return (
    <LoginFrame title={t('ربط تطبيق', 'Connect an app')}>
      <div className={s.moving} role="status">
        {failed ? (
          <>
            {t('تعذّر الوصول إلى حسابك. تحقق من اتصالك بالإنترنت.', 'Your account could not be reached. Check the connection.')}
            <Button onClick={() => (stuck ? location.replace(askAgain(query)) : void refetch())}>{t('إعادة المحاولة', 'Try again')}</Button>
          </>
        ) : (
          <>
            <Spinner size={30} />
            {t('لحظة من فضلك', 'One moment')}
          </>
        )}
      </div>
    </LoginFrame>
  );
}
