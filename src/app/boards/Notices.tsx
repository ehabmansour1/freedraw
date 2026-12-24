'use client';

import { CloudOff, HardDrive, LifeBuoy, X } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Button, IconButton, LinkButton, toast } from '@/components';
import { useI18n } from '@/i18n';
import { useSession } from '@/lib/auth-client';
import { useOnline } from '@/pwa';
import { authMessage } from '@/site/auth-messages';
import { loginPath } from '@/site/next-path';
import { RecoveryCode } from '@/site/RecoveryCode';
import { DEVICE_ONLY, hideReminder, isDue, isHidden, noteReminder, recoveryKey } from '@/site/reminders';
import { useMounted } from '@/site/use-mounted';
import { useRecovery } from '@/site/use-recovery';
import { useAccount } from '@/sync/account';
import { useBoards } from '@/sync/boards';
import s from './boards.module.css';

/**
 * At most one calm line: the most useful thing to know now. Advice that was due
 * on the last visit stands above the boards from the first moment on. What only
 * turns out while the page is open comes after the boards, where it moves
 * nothing, and goes to the top the next time.
 */
export function useNotice(): { at: 'top' | 'end'; notice: ReactNode } {
  const { t } = useI18n();
  const online = useOnline();
  const { data } = useSession();
  const { account, expired } = useAccount();
  const key = account ? recoveryKey(account.id) : DEVICE_ONLY;
  const mounted = useMounted();
  // Read once: what is noted for the next visit must not move anything now.
  const { early, hidden } = useMemo(() => ({ early: mounted && isDue(key), hidden: mounted && isHidden(key) }), [key, mounted]);

  if (!online) {
    const notice = (
      <Notice icon={<CloudOff />}>
        {account
          ? t('أنت غير متصل. لوحاتك على هذا الجهاز تعمل كالمعتاد، وما ترسمه يُرفع عند عودة الاتصال.', 'You are offline. The boards on this device work as usual, and new work is uploaded when the connection is back.')
          : t('أنت غير متصل، ولوحاتك تعمل كالمعتاد.', 'You are offline, and your boards work as usual.')}
      </Notice>
    );
    return { at: 'top', notice };
  }
  if (account && expired) {
    const notice = (
      <Notice icon={<CloudOff />} action={<LinkButton href={loginPath('in')}>{t('سجّل دخولك', 'Sign in')}</LinkButton>}>
        {t('انتهت جلستك. لوحاتك محفوظة على هذا الجهاز، وتُرفع تغييراتك بعد تسجيل الدخول.', 'Your session has ended. The boards are safe on this device, and changes are uploaded after you sign in.')}
      </Notice>
    );
    return { at: 'top', notice };
  }
  const at = early ? 'top' : 'end';
  if (account) return { at, notice: !hidden && <Reminder key={account.id} early={early} user={account.id} email={data?.user.email ?? ''} /> };
  // Signed in after all: this device is about to learn of it.
  return { at, notice: !data && <OnlyHere early={early} /> };
}

interface AdviceProps {
  /** Shown before it is certain, because it was due on the last visit. */
  early: boolean;
}

/** `due` is null as long as nobody knows. */
const isShown = (early: boolean, due: boolean | null) => (early ? due !== false : due === true);

/** For guests with boards. */
function OnlyHere({ early }: AdviceProps) {
  const { t } = useI18n();
  const { items, loading } = useBoards({ view: 'all', q: '' });
  const due = loading ? null : items.length > 0;
  useEffect(() => {
    if (due !== null) noteReminder(DEVICE_ONLY, due);
  }, [due]);
  if (!isShown(early, due)) return null;
  return (
    <Notice icon={<HardDrive />} action={<LinkButton href={loginPath('up')}>{t('أنشئ حسابًا', 'Create an account')}</LinkButton>}>
      {t('لوحاتك محفوظة على هذا الجهاز وحده. مع حساب تجدها على كل أجهزتك ولا تضيع.', 'Your boards are kept on this device only. With an account they are on all your devices, and safe.')}
    </Notice>
  );
}

/** Shown until there is a way back into the account besides the password, or until it is waved away. */
function Reminder({ early, user, email }: AdviceProps & { user: string; email: string }) {
  const { t, lang } = useI18n();
  const recovery = useRecovery();
  const [hidden, setHidden] = useState(false);
  const [busy, setBusy] = useState(false);

  const make = async () => {
    setBusy(true);
    const failure = await recovery.make();
    setBusy(false);
    if (failure) toast(authMessage(failure, lang), { tone: 'error' });
  };
  const hide = () => {
    setHidden(true);
    hideReminder(recoveryKey(user));
  };

  return (
    <>
      {!hidden && isShown(early, recovery.needed) && (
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
      <RecoveryCode code={recovery.code} email={email} onDone={recovery.done} />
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
