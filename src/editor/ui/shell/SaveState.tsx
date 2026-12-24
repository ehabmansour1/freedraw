'use client';

import { Check, CloudCheck, CloudOff, HardDrive, TriangleAlert } from 'lucide-react';
import { Button, cx, IconButton, Popover, Spinner } from '@/components';
import { useI18n } from '@/i18n';
import { runCommand } from '../../commands';
import { useEditor, useEditorApi, useEditorEnv } from '../../context';
import type { SaveStatus } from '../../store';
import s from './TopBar.module.css';

type Words = [ar: string, en: string];

/** Short form in the bar, long form in the panel behind it. */
const TEXT: Record<SaveStatus, { short: Words; long: Words }> = {
  local: {
    short: ['على هذا الجهاز', 'On this device'],
    long: ['اللوحة محفوظة على هذا الجهاز فقط. مسح بيانات المتصفح يمحوها.', 'The board is saved on this device only. Clearing the browser data removes it.'],
  },
  saving: { short: ['جارٍ الحفظ', 'Saving'], long: ['آخر ما رسمته محفوظ على جهازك ويُرفع الآن إلى حسابك.', 'Your last changes are on this device and on their way to your account.'] },
  saved: { short: ['محفوظة', 'Saved'], long: ['كل شيء محفوظ في حسابك وعلى هذا الجهاز.', 'Everything is saved in your account and on this device.'] },
  offline: {
    short: ['بلا اتصال', 'Offline'],
    long: ['لا يوجد اتصال بالإنترنت. ما ترسمه يُحفظ على هذا الجهاز، ثم يُرفع عند عودة الاتصال.', 'There is no connection. Your work is kept on this device and sent when the connection is back.'],
  },
  error: {
    short: ['على هذا الجهاز فقط', 'On this device only'],
    long: ['تعذّر الحفظ في حسابك، وما ترسمه موجود على هذا الجهاز فقط. نزّل نسخة حتى لا يضيع.', 'Saving to your account did not work, so your work is on this device only. Download a copy to be safe.'],
  },
};

/** A board behind a link is kept in the account of somebody else, also when its reader has one too. */
const SHARED: Partial<Record<SaveStatus, Words>> = {
  saving: ['آخر ما رسمته محفوظ على جهازك ويُرفع الآن إلى هذه اللوحة المشتركة.', 'Your last changes are on this device and on their way to this shared board.'],
  saved: ['كل شيء محفوظ في هذه اللوحة المشتركة.', 'Everything is saved in this shared board.'],
  error: [
    'تعذّر الحفظ في هذه اللوحة المشتركة، وما ترسمه موجود على هذا الجهاز فقط. نزّل نسخة حتى لا يضيع.',
    'Saving to this shared board did not work, so your work is on this device only. Download a copy to be safe.',
  ],
};

export const saveText = (status: SaveStatus, shared: boolean): { short: Words; long: Words } => ({
  short: TEXT[status].short,
  long: (shared && SHARED[status]) || TEXT[status].long,
});

const ICON: Record<SaveStatus, React.ReactNode> = {
  local: <HardDrive aria-hidden="true" />,
  saving: <Spinner />,
  saved: <CloudCheck aria-hidden="true" />,
  offline: <CloudOff aria-hidden="true" />,
  error: <TriangleAlert aria-hidden="true" />,
};

/** Says where the drawing is safe. A click explains it and offers what helps. */
export function SaveState({ compact }: { compact?: boolean }) {
  const { t } = useI18n();
  const editor = useEditorApi();
  const env = useEditorEnv();
  const status = useEditor((st) => st.save);
  const { short, long } = saveText(status, !!env.shareToken);
  const worry = status === 'offline' || status === 'error';
  const label = t(...short);

  return (
    <>
      <Popover
        label={t('حالة الحفظ', 'Saving')}
        align="start"
        className={s.explain}
        trigger={
          compact ? (
            <IconButton label={label} icon={ICON[status]} className={cx(s.saveIcon, status === 'error' && s.wrong)} />
          ) : (
            <button type="button" className={cx(s.save, status === 'error' && s.wrong)}>
              {ICON[status]}
              {label}
            </button>
          )
        }
      >
        {(close) => (
          <>
            <p>{t(...long)}</p>
            <div className={s.actions}>
              {status === 'local' && !env.user && !env.shareToken && env.signIn && (
                <Button variant="primary" onClick={env.signIn}>
                  {t('تسجيل الدخول لحفظها في حسابك', 'Sign in to save it in your account')}
                </Button>
              )}
              {worry && env.save && (
                <Button variant="primary" onClick={() => { close(); void env.save?.(); }}>
                  {t('المحاولة الآن', 'Try now')}
                </Button>
              )}
              {status !== 'saved' && status !== 'saving' && (
                <Button onClick={() => { close(); runCommand('export-file', editor, env); }}>{t('تنزيل نسخة', 'Download a copy')}</Button>
              )}
              {(status === 'saved' || status === 'saving') && (
                <Button icon={<Check />} onClick={close}>{t('حسنًا', 'All right')}</Button>
              )}
            </div>
          </>
        )}
      </Popover>
      {/* Every save would be noise; losing the connection is worth hearing. */}
      <span className="sr-only" role="status">{worry ? t(...long) : ''}</span>
    </>
  );
}
