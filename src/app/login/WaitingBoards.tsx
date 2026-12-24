'use client';

import { useMemo } from 'react';
import { Sketch } from '@/components';
import { useI18n } from '@/i18n';
import { useBoards } from '@/sync/boards';
import { BOARDS_OBJECT, counted } from '@/site/count';
import { drawing } from '@/site/drawing';
import s from './login.module.css';

export interface WaitingBoardsProps {
  mode: 'in' | 'up';
  /** The board somebody comes from. It moves without a question. */
  meant?: string;
}

/** A note stuck beside the form: what becomes of the boards drawn here without an account. */
export function WaitingBoards({ mode, meant }: WaitingBoardsProps) {
  const { lang } = useI18n();
  const { items } = useBoards({ view: 'all', q: '' });
  const boards = items.filter((b) => b.place === 'device' && b.count > 0);
  const here = boards.length;
  const asked = boards.filter((b) => b.id !== meant).length;
  const come = mode === 'up' || boards.every((b) => b.id === meant);
  const [ar, en] = come
    ? here === 1
      ? ['اللوحة التي رسمتها هنا تنتقل معك إلى حسابك', 'The board you drew here moves to your account']
      : [`ننقل ${counted(here, 'ar', BOARDS_OBJECT)} من هذا الجهاز إلى حسابك`, `${counted(here, 'en', BOARDS_OBJECT)} on this device move to your account`]
    : here === 1
      ? ['بعد الدخول نسألك إن كانت اللوحة المرسومة هنا لك', 'After you sign in, we ask if the board drawn here is yours']
      : [`بعد الدخول نسألك عن ${counted(asked, 'ar', BOARDS_OBJECT)} على هذا الجهاز`, `After you sign in, we ask about ${counted(asked, 'en', BOARDS_OBJECT)} on this device`];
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
