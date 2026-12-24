'use client';

import { uiFont } from '@/app/ui-font';
import { Button } from '@/components';
import { I18nProvider, useI18n } from '@/i18n';
import { useTheme } from '@/lib/theme';
import { MessagePage } from '@/pwa/MessagePage';
import './globals.css';

/** Replaces the whole document when the root layout itself fails, so it brings everything along. */
export default function GlobalError() {
  return (
    <html lang="ar" dir="rtl" className={uiFont} suppressHydrationWarning>
      <body>
        <I18nProvider>
          <Broken />
        </I18nProvider>
      </body>
    </html>
  );
}

function Broken() {
  const { t } = useI18n();
  // Puts the chosen theme back on the new document.
  useTheme();
  return (
    <MessagePage
      art="tangled"
      title={t('توقف رسم حُر فجأة', 'freedraw stopped unexpectedly')}
      text={t(
        'ما رسمته محفوظ على هذا الجهاز. أعد تحميل الصفحة لتكمل من حيث توقفت.',
        'What you drew is saved on this device. Reload the page to go on where you stopped.',
      )}
    >
      <title>{t('خلل غير متوقع', 'Unexpected error')}</title>
      <Button variant="primary" size="l" onClick={() => location.reload()}>
        {t('إعادة تحميل الصفحة', 'Reload the page')}
      </Button>
    </MessagePage>
  );
}
