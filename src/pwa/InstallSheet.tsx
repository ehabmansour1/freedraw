'use client';

import { Share, SquarePlus } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Button, Dialog, LinkButton, SketchBox, Spinner } from '@/components';
import { useI18n } from '@/i18n';
import { useSession } from '@/lib/auth-client';
import s from './InstallSheet.module.css';

/**
 * How to install on an iPhone or iPad, where no button can do it. The installed
 * app starts with empty storage there, so guests are asked to sign in first:
 * otherwise their boards would seem to be gone.
 */
export function InstallSheet({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const { data, isPending } = useSession();
  const [asGuest, setAsGuest] = useState(false);
  const askToSignIn = !isPending && !data && !asGuest;

  return (
    <Dialog
      open
      onClose={onClose}
      title={t('ثبّت رسم حُر على جهازك', 'Install freedraw on your device')}
      footer={
        askToSignIn && (
          <>
            <Button onClick={() => setAsGuest(true)}>{t('المتابعة دون حساب', 'Continue without an account')}</Button>
            <LinkButton href="/login" variant="primary" onClick={onClose}>
              {t('تسجيل الدخول', 'Sign in')}
            </LinkButton>
          </>
        )
      }
    >
      {isPending ? (
        <Spinner label={t('لحظة من فضلك', 'One moment')} />
      ) : askToSignIn ? (
        <p>
          {t(
            'للتطبيق المثبَّت ذاكرة خاصة به لا يرى فيها ما رسمته في المتصفح. سجّل الدخول أولًا لتنتقل لوحاتك معك.',
            'The installed app has a storage of its own and cannot see what you drew in the browser. Sign in first to take your boards with you.',
          )}
        </p>
      ) : (
        <Steps signedIn={data !== null} />
      )}
    </Dialog>
  );
}

function Steps({ signedIn }: { signedIn: boolean }) {
  const { t } = useI18n();
  return (
    <>
      <ol className={s.steps}>
        <Step n={1} icon={<Share />} title={t('اضغط زر المشاركة', 'Tap the Share button')}>
          {t('تجده في شريط المتصفح، أو داخل زر النقاط الثلاث.', 'It is in the browser bar, or behind the three dots.')}
        </Step>
        <Step n={2} icon={<SquarePlus />} title={t('اختر «إضافة إلى الشاشة الرئيسية»', 'Choose “Add to Home Screen”')}>
          {t('مرّر القائمة إلى الأسفل إن لم تظهر لك.', 'Scroll down the list if you do not see it.')}
        </Step>
        <Step n={3} title={t('اضغط «إضافة»', 'Tap “Add”')}>
          {t('ستجد رسم حُر بين تطبيقاتك، ويعمل بلا إنترنت.', 'freedraw appears among your apps, and works offline.')}
        </Step>
      </ol>
      {signedIn && (
        <p className={s.note}>
          {t('عند أول فتح سجّل الدخول بالحساب نفسه لتظهر لوحاتك.', 'Sign in with the same account the first time you open it, and your boards appear.')}
        </p>
      )}
    </>
  );
}

function Step({ n, icon, title, children }: { n: number; icon?: ReactNode; title: string; children: ReactNode }) {
  return (
    <li className={s.step}>
      <SketchBox kind="ellipse" seed={n * 7} status="ready" className={s.number} aria-hidden="true">
        {n}
      </SketchBox>
      <div>
        <h2 className={s.title}>
          {title}
          {icon}
        </h2>
        <p className={s.hint}>{children}</p>
      </div>
    </li>
  );
}
