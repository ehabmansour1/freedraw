'use client';

import { LinkButton } from '@/components';
import { useI18n } from '@/i18n';
import { MessagePage } from '@/pwa/MessagePage';

/** The app asked in a way that nobody can say yes to. */
export function RefusedMessage() {
  const { t } = useI18n();
  return (
    <MessagePage
      art="tangled"
      title={t('لم يكتمل الربط', 'The app could not be connected')}
      text={t(
        'طلب التطبيق ناقص أو غير صحيح. عُد إليه وابدأ الربط من جديد.',
        'The request of the app is incomplete or wrong. Go back to it and start connecting again.',
      )}
    >
      <LinkButton href="/ai" variant="primary" size="l">
        {t('كيف أربط تطبيقًا؟', 'How to connect an app')}
      </LinkButton>
      <LinkButton href="/boards" size="l">
        {t('لوحاتي', 'My boards')}
      </LinkButton>
    </MessagePage>
  );
}
