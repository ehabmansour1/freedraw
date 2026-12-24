'use client';

import { useLayoutEffect } from 'react';
import { useI18n } from '@/i18n';

/**
 * Names the page in tabs, history and screen readers, in the language that was
 * chosen. Pages are prerendered in Arabic, so their metadata only knows that
 * one. `whole` is for a title that has the name of the app in it already.
 */
export function usePageTitle(title: string, o: { whole?: boolean } = {}): void {
  const { t } = useI18n();
  const full = o.whole ? title : `${title} · ${t('رسم حُر', 'freedraw')}`;
  // Not a passive effect: the page after this one must find nobody who writes the old name back.
  useLayoutEffect(() => {
    const write = () => {
      if (document.title !== full) document.title = full;
    };
    write();
    // Next.js writes the title of the metadata when it gets there, which is often after this.
    const changes = new MutationObserver(write);
    changes.observe(document.head, { childList: true, characterData: true, subtree: true });
    return () => changes.disconnect();
  }, [full]);
}
