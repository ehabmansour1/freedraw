'use client';

import { useState, type FormEvent } from 'react';
import { forgetLangs } from '@/board/view-lang';
import { Button, Dialog, Field } from '@/components';
import { useI18n } from '@/i18n';
import { authClient } from '@/lib/auth-client';
import { forgetPictures } from '@/pwa';
import { ask } from '@/site/ask';
import { authMessage, isCancelled, type AuthFailure } from '@/site/auth-messages';
import { forgetAccountBoards } from '@/sync/boards';
import { LEAVE, leave } from '@/site/sign-out';
import { useRecentSignIn } from '@/site/useRecentSignIn';
import s from './account.module.css';

export function DeleteAccount({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useI18n();
  const recent = useRecentSignIn();
  const [gone, setGone] = useState(false);
  return (
    <>
      <Dialog
        open={open}
        onClose={gone ? leave : onClose}
        size="s"
        title={gone ? t('حُذف حسابك', 'Your account is deleted') : t('حذف الحساب', 'Delete the account')}
      >
        {gone ? (
          <div className={s.form}>
            <p>{t('لم يبقَ منه ولا من لوحاته شيء. يمكنك متابعة الرسم بدون حساب.', 'Nothing of it or its boards is left. You can go on drawing without an account.')}</p>
            <Button variant="primary" autoFocus onClick={leave}>
              {t('إلى الصفحة الرئيسية', 'To the home page')}
            </Button>
          </div>
        ) : (
          <DeleteForm run={recent.run} onGone={() => setGone(true)} />
        )}
      </Dialog>
      {recent.dialog}
    </>
  );
}

function DeleteForm({ run, onGone }: { run: ReturnType<typeof useRecentSignIn>['run']; onGone: () => void }) {
  const { t, lang } = useI18n();
  const [typed, setTyped] = useState('');
  const [failure, setFailure] = useState<AuthFailure | null>(null);
  const [busy, setBusy] = useState(false);
  const word = t('حذف حسابي', 'delete my account');

  const remove = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || typed.trim().toLowerCase() !== word) return;
    setBusy(true);
    const { failure } = await run(() => ask((options) => authClient.deleteUser({}, { ...options, ...LEAVE })));
    if (failure) {
      setBusy(false);
      return setFailure(isCancelled(failure) ? null : failure);
    }
    await Promise.all([forgetAccountBoards({ all: true }), forgetPictures()]);
    forgetLangs();
    onGone();
  };

  return (
    <form className={s.form} onSubmit={(e) => void remove(e)}>
      <p>
        {t(
          'يُحذف حسابك ولوحاتك وروابط مشاركتها نهائيًا من كل مكان، ولا يمكن التراجع. نزّل لوحاتك أولًا إن كنت تحتاج إليها.',
          'Your account, your boards and their share links are deleted everywhere, for good. Download your boards first if you need them.',
        )}
      </p>
      <Field
        label={t(`اكتب «${word}» للتأكيد`, `Type “${word}” to confirm`)}
        autoFocus
        autoComplete="off"
        autoCapitalize="none"
        value={typed}
        error={failure && authMessage(failure, lang)}
        onChange={(e) => {
          setTyped(e.target.value);
          setFailure(null);
        }}
      />
      <Button type="submit" variant="danger" busy={busy} disabled={typed.trim().toLowerCase() !== word}>
        {t('حذف الحساب نهائيًا', 'Delete the account for good')}
      </Button>
    </form>
  );
}
