'use client';

import { useEffect, useRef } from 'react';
import { Button, LinkButton } from '@/components';
import { useI18n } from '@/i18n';
import { MessagePage } from './MessagePage';
import { useOnline } from './online';

/**
 * Shown by the service worker in place of a page it has no copy of. The address
 * bar still holds the wanted address, so a reload is all it takes to get there.
 */
export function OfflineMessage() {
  const { t } = useI18n();

  const online = useOnline();
  const wasOffline = useRef(false);

  // The browser's own "online" event comes too early, sometimes even without a
  // connection. A reload then would undo whatever link was followed meanwhile.
  useEffect(() => {
    if (!online) wasOffline.current = true;
    // Opened by its own address there is nothing to go on to.
    else if (wasOffline.current && location.pathname !== '/offline') location.reload();
  }, [online]);

  return (
    <MessagePage
      art="offline"
      title={t('لا يوجد اتصال', 'No connection')}
      text={t(
        'هذه الصفحة تحتاج إلى الإنترنت، وستُفتح وحدها حين يعود. لوحاتك المحفوظة على هذا الجهاز تعمل بدونه.',
        'This page needs the internet and will open by itself when it is back. The boards saved on this device work without it.',
      )}
    >
      <LinkButton href="/boards" variant="primary" size="l">
        {t('لوحاتي', 'My boards')}
      </LinkButton>
      <Button size="l" onClick={() => location.reload()}>
        {t('إعادة المحاولة', 'Try again')}
      </Button>
    </MessagePage>
  );
}
