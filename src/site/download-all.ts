'use client';

import { useState } from 'react';
import { toast } from '@/components';
import type { Lang } from '@/engine/types';
import { useI18n } from '@/i18n';
import { exportAll } from '@/sync/boards';
import { BOARDS_OBJECT, counted } from './count';

/** So many names can still be read in a message. */
const NAMED = 6;

/** What the file does not hold, or null when it holds everything. People delete their account relying on it. */
export function whatIsLeftOut({ file, missing, listKnown }: { file: Blob | null; missing: readonly string[]; listKnown: boolean }, lang: Lang): string | null {
  const t = (ar: string, en: string) => (lang === 'ar' ? ar : en);
  if (!file && !missing.length && listKnown) return t('لا توجد لوحات لتنزيلها.', 'There are no boards to download.');
  const more = missing.length - NAMED;
  // Isolated, so that a Latin name does not turn the sentence around.
  const names = missing.slice(0, NAMED).map((title) => t(`«\u2068${title || 'لوحة بلا عنوان'}\u2069»`, `“\u2068${title || 'Untitled board'}\u2069”`));
  if (more > 0) names.push(t(`${counted(more, 'ar', BOARDS_OBJECT)} غيرها`, `${counted(more, 'en', BOARDS_OBJECT)} more`));
  const list = new Intl.ListFormat(lang, { type: 'conjunction' }).format(names);
  const says = [
    file
      ? missing.length > 0 && t('الملف الذي نزّلناه ناقص.', 'The downloaded file is not complete.')
      : t('لم ننزّل شيئًا.', 'Nothing was downloaded.'),
    missing.length > 0 && t(`لم نستطع قراءة هذه اللوحات كاملة: ${list}.`, `These boards could not be read completely: ${list}.`),
    !listKnown &&
      (file
        ? t('لم نستطع سؤال الخادم عن لوحاتك، فقد تنقص الملف لوحات من أجهزتك الأخرى.', 'The server could not be asked about your boards, so boards from your other devices may be missing in the file.')
        : t('لم نستطع سؤال الخادم عن لوحاتك.', 'The server could not be asked about your boards.')),
  ].filter(Boolean);
  if (!says.length) return null;
  return [...says, t('تحقق من اتصالك ثم نزّلها مرة أخرى.', 'Check the connection and download them again.')].join(' ');
}

/** Saves every board in one file, and says so when some of them are not in it. */
export function useDownloadAll() {
  const { t, lang } = useI18n();
  const [busy, setBusy] = useState(false);
  const start = async () => {
    setBusy(true);
    try {
      const [all, { download }] = await Promise.all([exportAll(), import('@/export')]);
      if (all.file) download(all.file, `freedraw-${new Date().toISOString().slice(0, 10)}`);
      const leftOut = whatIsLeftOut(all, lang);
      // An error stays on the screen until somebody has read it.
      if (leftOut) toast(leftOut, { tone: 'error' });
    } catch {
      toast(t('تعذّر تجهيز الملف. تحقق من اتصالك وحاول مرة أخرى.', 'The file could not be made. Check the connection and try again.'), { tone: 'error' });
    }
    setBusy(false);
  };
  return { busy, start };
}
