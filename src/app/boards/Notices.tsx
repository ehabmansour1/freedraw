'use client';

import { CloudOff, HardDrive, LifeBuoy, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Button, IconButton, LinkButton, toast } from '@/components';
import { useI18n } from '@/i18n';
import { useSession } from '@/lib/auth-client';
import { useOnline } from '@/pwa';
import { authMessage } from '@/site/auth-messages';
import { loginPath } from '@/site/next-path';
import { RecoveryCode } from '@/site/RecoveryCode';
import { useRecovery } from '@/site/use-recovery';
import { useAccount } from '@/sync/account';
import s from './boards.module.css';

/** At most one calm line above the boards: the most useful thing to know now. */
export function Notices({ hasBoards }: { hasBoards: boolean }) {
  const { t } = useI18n();
  const online = useOnline();
  const { data, isPending, error } = useSession();
  const { account, expired } = useAccount();

  if (!online) {
    return (
      <Notice icon={<CloudOff />}>
        {account
          ? t('أنت غير متصل. لوحاتك على هذا الجهاز تعمل كالمعتاد، وما ترسمه يُرفع عند عودة الاتصال.', 'You are offline. The boards on this device work as usual, and new work is uploaded when the connection is back.')
          : t('أنت غير متصل، ولوحاتك تعمل كالمعتاد.', 'You are offline, and your boards work as usual.')}
      </Notice>
    );
  }
  if (account && expired) {
    return (
      <Notice icon={<CloudOff />} action={<LinkButton href={loginPath('in')}>{t('سجّل دخولك', 'Sign in')}</LinkButton>}>
        {t('انتهت جلستك. لوحاتك محفوظة على هذا الجهاز، وتُرفع تغييراتك بعد تسجيل الدخول.', 'Your session has ended. The boards are safe on this device, and changes are uploaded after you sign in.')}
      </Notice>
    );
  }
  if (isPending || error) return null;
  if (data) return <Reminder key={data.user.id} user={data.user.id} email={data.user.email} />;
  if (!hasBoards) return null;
  return (
    <Notice icon={<HardDrive />} action={<LinkButton href={loginPath('up')}>{t('أنشئ حسابًا', 'Create an account')}</LinkButton>}>
      {t('لوحاتك محفوظة على هذا الجهاز وحده. مع حساب تجدها على كل أجهزتك ولا تضيع.', 'Your boards are kept on this device only. With an account they are on all your devices, and safe.')}
    </Notice>
  );
}

const hiddenKey = (user: string) => `recovery-reminder-${user}`;

function wasHidden(user: string): boolean {
  try {
    return localStorage.getItem(hiddenKey(user)) !== null;
  } catch {
    return false;
  }
}

/** Shown until there is a way back into the account besides the password, or until it is waved away. */
function Reminder({ user, email }: { user: string; email: string }) {
  const { t, lang } = useI18n();
  const recovery = useRecovery();
  const [hidden, setHidden] = useState(() => wasHidden(user));
  const [busy, setBusy] = useState(false);
  const { state, code } = recovery;
  const needed = state !== null && state.createdAt === null && state.passkeys === 0;

  const make = async () => {
    setBusy(true);
    const failure = await recovery.make();
    setBusy(false);
    if (failure) toast(authMessage(failure, lang), { tone: 'error' });
  };
  const hide = () => {
    setHidden(true);
    try {
      localStorage.setItem(hiddenKey(user), '1');
    } catch {
      // Private mode: hidden until the page is opened again.
    }
  };

  return (
    <>
      {needed && !hidden && (
        <Notice
          icon={<LifeBuoy />}
          action={
            <>
              <Button busy={busy} onClick={() => void make()}>
                {t('إنشاء الرمز', 'Make the code')}
              </Button>
              <IconButton label={t('إخفاء التذكير', 'Hide the reminder')} icon={<X />} onClick={hide} />
            </>
          }
        >
          {t('احفظ رمز استرداد لحسابك، فهو طريق عودتك إن نسيت كلمة المرور.', 'Save a recovery code for your account. It is your way back in if you forget the password.')}
        </Notice>
      )}
      <RecoveryCode code={code} email={email} onDone={recovery.done} />
      {recovery.dialog}
    </>
  );
}

function Notice({ icon, action, children }: { icon: ReactNode; action?: ReactNode; children: ReactNode }) {
  return (
    <aside className={s.notice}>
      <span className={s.noticeIcon} aria-hidden="true">
        {icon}
      </span>
      <p>{children}</p>
      {action && <div className={s.noticeAction}>{action}</div>}
    </aside>
  );
}
