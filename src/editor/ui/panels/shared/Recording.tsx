'use client';

import { useId } from 'react';
import { Button } from '@/components';
import { useI18n } from '@/i18n';
import type { Recorder } from './video';
import s from './Recording.module.css';

/** How far the film is, with a way to stop it. */
export function Recording({ video }: { video: Recorder }) {
  const { t } = useI18n();
  const id = useId();
  if (video.part === null) return null;
  const percent = Math.round(video.part * 100);
  return (
    <div className={s.row}>
      <label htmlFor={id}>{t('يُسجَّل الفيديو الآن', 'Recording the video')}</label>
      <progress id={id} max={100} value={percent} />
      <span className={s.percent} dir="ltr">
        {percent}%
      </span>
      <Button onClick={video.stop}>{t('إلغاء', 'Cancel')}</Button>
    </div>
  );
}
