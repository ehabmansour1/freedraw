'use client';

import { LinkButton } from '@/components';
import { useI18n } from '@/i18n';
import { MessagePage } from './MessagePage';

export function NotFoundMessage() {
  const { t } = useI18n();
  return (
    <MessagePage
      art="missing"
      title={t('لا شيء هنا', 'Nothing here')}
      tab={t('الصفحة غير موجودة', 'Page not found')}
      text={t(
        'الصفحة غير موجودة. ربما تغيّر عنوانها، أو أوقف صاحب اللوحة مشاركتها.',
        'This page does not exist. The address may have changed, or the owner of the board stopped sharing it.',
      )}
    >
      <LinkButton href="/boards" variant="primary" size="l">
        {t('لوحاتي', 'My boards')}
      </LinkButton>
      <LinkButton href="/new" size="l">
        {t('لوحة جديدة', 'New board')}
      </LinkButton>
    </MessagePage>
  );
}
