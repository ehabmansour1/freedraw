'use client';

import { Button, LinkButton } from '@/components';
import { useI18n } from '@/i18n';
import { MessagePage } from '@/pwa/MessagePage';

export default function ErrorPage({ retry }: { error: unknown; retry: () => void }) {
  const { t } = useI18n();
  return (
    <MessagePage
      art="tangled"
      title={t('تعثّر فتح الصفحة', 'This page got stuck')}
      text={t(
        'حدث خلل غير متوقع. ما رسمته محفوظ على هذا الجهاز، فجرّب فتحها من جديد.',
        'Something unexpected went wrong. What you drew is saved on this device, so try opening it again.',
      )}
    >
      <Button variant="primary" size="l" onClick={retry}>
        {t('إعادة المحاولة', 'Try again')}
      </Button>
      <LinkButton href="/boards" size="l">
        {t('لوحاتي', 'My boards')}
      </LinkButton>
    </MessagePage>
  );
}
