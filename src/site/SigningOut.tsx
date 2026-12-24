'use client';

import { CloudUpload, Download, LogOut } from 'lucide-react';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { Button, Dialog, toast } from '@/components';
import { forgetLangs } from '@/board/view-lang';
import { useI18n } from '@/i18n';
import { signOut } from '@/lib/auth-client';
import { forgetPictures, useOnline } from '@/pwa';
import { ask } from './ask';
import { authMessage } from './auth-messages';
import { forgetAccountBoards, useBoards } from '@/sync/boards';
import { askServer } from '@/sync/list';
import { BOARDS_OBJECT, counted } from './count';
import { useDownloadAll } from './download-all';
import { LEAVE, leave } from './sign-out';
import s from './SigningOut.module.css';

/**
 * Signs out of this browser and takes the boards of the account off it. Work
 * the server does not have yet stays behind, where only the same person gets it
 * back, so then it asks first.
 */
export function SigningOut({ onClose }: { onClose: () => void }) {
  const { t, lang } = useI18n();
  const online = useOnline();
  const { items, loading } = useBoards({ view: 'all', q: '' });
  const downloads = useDownloadAll();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sending, setSending] = useState(false);
  const started = useRef(false);
  const unsent = items.filter((b) => b.place === 'account' && b.pending).length;
  // Stays open when the last board arrives, so that the answer can be read.
  if (unsent > 0 && !asking) setAsking(true);

  const out = async () => {
    setBusy(true);
    const { failure } = await ask((options) => signOut({}, { ...options, ...LEAVE }));
    if (failure) {
      toast(authMessage(failure, lang), { tone: 'error' });
      return onClose();
    }
    await Promise.all([forgetAccountBoards(), forgetPictures()]);
    forgetLangs();
    leave();
  };

  const send = async () => {
    setSending(true);
    await askServer();
    setSending(false);
  };

  const nothingToAsk = !loading && unsent === 0 && !asking;
  const outAtOnce = useEffectEvent(() => void out());
  useEffect(() => {
    if (!nothingToAsk || started.current) return;
    started.current = true;
    outAtOnce();
  }, [nothingToAsk]);

  if (!asking) return null;
  return (
    <Dialog
      open
      size="s"
      onClose={onClose}
      title={unsent ? t('لوحات لم تُرفع بعد', 'Boards not uploaded yet') : t('رُفعت كل لوحاتك', 'All your boards are uploaded')}
      footer={
        <>
          <Button variant={unsent ? 'primary' : 'plain'} onClick={onClose}>
            {t('ابقَ في حسابك', 'Stay signed in')}
          </Button>
          <Button variant={unsent ? 'plain' : 'primary'} icon={<LogOut />} busy={busy} onClick={() => void out()}>
            {unsent ? t('اخرج دون رفعها', 'Sign out anyway') : t('سجّل خروجك', 'Sign out')}
          </Button>
        </>
      }
    >
      <div className={s.words} aria-live="polite">
        {unsent ? (
          <>
            <p>
              {t(
                `على هذا الجهاز تغييرات في ${counted(unsent, 'ar', BOARDS_OBJECT)} لم تصل إلى حسابك. إن خرجت الآن فلن تجدها على أجهزتك الأخرى، وتُرفع حين تدخل بحسابك من هذا الجهاز.`,
                `This device has changes in ${counted(unsent, 'en', BOARDS_OBJECT)} that have not reached your account. If you sign out now, your other devices will not have them until you sign in here again.`,
              )}
            </p>
            <p>
              {online
                ? t('ارفعها الآن، أو نزّل نسخة من لوحاتك.', 'Upload them now, or download a copy of your boards.')
                : t('لا يوجد اتصال الآن. يبدأ الرفع وحده عند عودته، أو نزّل نسخة من لوحاتك.', 'There is no connection now. The upload starts by itself when it is back, or download a copy of your boards.')}
            </p>
            <div className={s.ways}>
              {online && (
                <Button icon={<CloudUpload />} busy={sending} onClick={() => void send()}>
                  {t('ارفعها الآن', 'Upload now')}
                </Button>
              )}
              <Button icon={<Download />} busy={downloads.busy} onClick={() => void downloads.start()}>
                {t('نزّل نسخة', 'Download a copy')}
              </Button>
            </div>
          </>
        ) : (
          <p>{t('يمكنك الخروج الآن بأمان.', 'It is safe to sign out now.')}</p>
        )}
      </div>
    </Dialog>
  );
}
