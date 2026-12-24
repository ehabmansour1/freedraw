'use client';

import { Button, Dialog } from '@/components';
import { useI18n } from '@/i18n';

/** A browser only gives the whole screen to a page after a click, so a presentation that was opened through a link asks for one. */
export function StartShow({ onStart, onClose }: { onStart: () => void; onClose: () => void }) {
  const { t } = useI18n();
  return (
    <Dialog
      open
      size="s"
      onClose={onClose}
      title={t('العرض التقديمي جاهز', 'The presentation is ready')}
      footer={
        <>
          <Button onClick={onClose}>{t('فتح اللوحة فقط', 'Only open the board')}</Button>
          <Button variant="primary" autoFocus onClick={onStart}>
            {t('ابدأ العرض', 'Start presenting')}
          </Button>
        </>
      }
    >
      <p>{t('يملأ العرض الشاشة، ومفتاح Esc ينهيه.', 'The slides fill the screen. Esc ends the presentation.')}</p>
    </Dialog>
  );
}
