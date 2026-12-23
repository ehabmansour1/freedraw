'use client';

import { useState } from 'react';
import { toast } from '@/components';
import { useI18n } from '@/i18n';
import { exportAll } from '@/sync/boards';

/** Saves every board in one file. */
export function useDownloadAll() {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const start = async () => {
    setBusy(true);
    try {
      const [file, { download }] = await Promise.all([exportAll(), import('@/export')]);
      download(file, `freedraw-${new Date().toISOString().slice(0, 10)}`);
    } catch {
      toast(t('تعذّر تجهيز الملف. تحقق من اتصالك وحاول مرة أخرى.', 'The file could not be made. Check the connection and try again.'), { tone: 'error' });
    }
    setBusy(false);
  };
  return { busy, start };
}
