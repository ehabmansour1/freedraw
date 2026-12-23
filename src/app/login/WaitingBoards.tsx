'use client';

import { useMemo } from 'react';
import { Sketch } from '@/components';
import { useI18n } from '@/i18n';
import { useBoards } from '@/sync/boards';
import { BOARDS_OBJECT, counted } from '@/site/count';
import { drawing } from '@/site/drawing';
import s from './login.module.css';

/** A note stuck beside the form: the boards drawn before there was an account come along. */
export function WaitingBoards() {
  const { lang } = useI18n();
  const { items } = useBoards({ view: 'all', q: '' });
  const here = items.filter((b) => b.place === 'device').length;
  const ar = here === 1 ? 'اللوحة التي رسمتها هنا تنتقل معك إلى حسابك' : `ننقل ${counted(here, 'ar', BOARDS_OBJECT)} من هذا الجهاز إلى حسابك`;
  const en = here === 1 ? 'The board you drew here moves to your account' : `${counted(here, 'en', BOARDS_OBJECT)} on this device move to your account`;
  const note = useMemo(
    () =>
      drawing('waiting', lang, (b) => {
        b.note({ x: 0, y: 0, w: 214, h: 120 }, undefined, [ar, en], { fill: '#ffec99', fontSize: 29, align: 'center' });
      }),
    [lang, ar, en],
  );
  if (!here) return null;
  const text = lang === 'ar' ? ar : en;
  return (
    <>
      <Sketch className={s.note} padding={8} title={text} els={note} />
      <p className={s.noteInline}>{text}</p>
    </>
  );
}
