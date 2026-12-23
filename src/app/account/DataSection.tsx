'use client';

import { Download, LogOut } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components';
import { useI18n } from '@/i18n';
import { useDownloadAll } from '@/site/download-all';
import { useSignOut } from '@/site/sign-out';
import { DeleteAccount } from './DeleteAccount';
import { Section } from './Section';
import s from './account.module.css';

export function DataSection() {
  const { t } = useI18n();
  const signOut = useSignOut();
  const downloads = useDownloadAll();
  const [deleting, setDeleting] = useState(false);

  return (
    <>
      <Section title={t('لوحاتك', 'Your boards')}>
        <p className={s.quiet}>
          {t('ملف ZIP فيه كل لوحاتك، كل لوحة ملف ‎.freedraw تفتحه متى شئت.', 'A ZIP file with all your boards, each as a .freedraw file you can open whenever you like.')}
        </p>
        <Button icon={<Download />} busy={downloads.busy} onClick={() => void downloads.start()}>
          {t('تنزيل كل اللوحات', 'Download all boards')}
        </Button>
      </Section>
      <Section title={t('الخروج والحذف', 'Leaving')}>
        <div className={s.row}>
          <Button icon={<LogOut />} onClick={() => signOut.start()}>
            {t('تسجيل الخروج', 'Sign out')}
          </Button>
          <Button variant="ghost" className={s.error} onClick={() => setDeleting(true)}>
            {t('حذف الحساب', 'Delete the account')}
          </Button>
        </div>
        {signOut.dialog}
        <DeleteAccount open={deleting} onClose={() => setDeleting(false)} />
      </Section>
    </>
  );
}
