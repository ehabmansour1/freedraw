'use client';

import { useEffect } from 'react';
import { Button, LinkButton } from '@/components';
import { useI18n } from '@/i18n';
import { useOnline } from '@/pwa';
import { MessagePage } from '@/pwa/MessagePage';
import { loginPath } from '@/site/next-path';
import type { Problem } from '@/sync/session';

export interface BoardProblemPageProps {
  problem: Problem;
  retry: () => void;
  boardId: string;
  shareToken?: string;
  embed?: boolean;
}

/** The board did not open: why, and what can be done now. */
export function BoardProblemPage({ problem, retry, boardId, shareToken, embed }: BoardProblemPageProps) {
  const { t } = useI18n();
  const online = useOnline();
  const waiting = problem === 'offline' && online;
  useEffect(() => {
    if (waiting) retry();
  }, [waiting, retry]);

  if (problem === 'missing' && shareToken) return <DeadLink embed={embed} />;

  const boards = <LinkButton href="/boards" size="l">{t('لوحاتي', 'My boards')}</LinkButton>;
  const again = <Button variant="primary" size="l" onClick={retry}>{t('إعادة المحاولة', 'Try again')}</Button>;
  switch (problem) {
    case 'missing':
      return (
        <MessagePage
          art="missing"
          title={t('لم نجد هذه اللوحة', 'We cannot find this board')}
          text={t('ربما حُذفت، أو أنها في حساب آخر. إن أرسلها إليك أحد فاطلب منه رابط المشاركة.', 'It may have been deleted, or it belongs to another account. If somebody sent it to you, ask them for the share link.')}
        >
          <LinkButton href="/boards" variant="primary" size="l">{t('لوحاتي', 'My boards')}</LinkButton>
          <LinkButton href="/new" prefetch={false} size="l">{t('لوحة جديدة', 'New board')}</LinkButton>
        </MessagePage>
      );
    case 'signed_out':
      return (
        <MessagePage
          art="missing"
          title={t('سجّل دخولك لفتح اللوحة', 'Sign in to open this board')}
          text={t('هذه اللوحة ليست على هذا الجهاز. إن كانت في حسابك فستُفتح بعد الدخول مباشرة.', 'This board is not on this device. If it is in your account, it opens right after you sign in.')}
        >
          <LinkButton href={loginPath('in', `/d/${boardId}`)} variant="primary" size="l">{t('تسجيل الدخول', 'Sign in')}</LinkButton>
          <LinkButton href="/new" prefetch={false} size="l">{t('لوحة جديدة', 'New board')}</LinkButton>
        </MessagePage>
      );
    case 'offline':
      return (
        <MessagePage
          live
          art="offline"
          title={t('لا يوجد اتصال', 'No connection')}
          text={t('لم تُفتح هذه اللوحة على هذا الجهاز من قبل. تُفتح تلقائيًا عند عودة الاتصال.', 'This board has never been opened on this device. It opens by itself when the connection is back.')}
        >
          {again}
          {!embed && boards}
        </MessagePage>
      );
    case 'newer':
      return (
        <MessagePage
          art="tangled"
          title={t('هذه الصفحة قديمة', 'This page is out of date')}
          text={t('حُفظت اللوحة بإصدار أحدث من رسم حُر. أعد تحميل الصفحة لتفتحها.', 'The board was saved with a newer version of freedraw. Reload the page to open it.')}
        >
          <Button variant="primary" size="l" onClick={() => location.reload()}>{t('إعادة التحميل', 'Reload')}</Button>
        </MessagePage>
      );
    case 'server':
      return (
        <MessagePage
          art="tangled"
          title={t('تعذّر فتح اللوحة', 'The board did not open')}
          text={t('الخلل من جهتنا، ولوحتك محفوظة. حاول مرة أخرى بعد قليل.', 'The problem is on our side, and your board is safe. Try again in a moment.')}
        >
          {again}
          {!embed && boards}
        </MessagePage>
      );
  }
}

/** A link that was turned off, replaced, or mistyped. Which of them it was is nobody's business. */
export function DeadLink({ embed }: { embed?: boolean }) {
  const { t } = useI18n();
  return (
    <MessagePage
      art="missing"
      title={t('الرابط لم يعد يعمل', 'This link no longer works')}
      text={t('أوقف صاحب اللوحة مشاركتها، أو أنشأ لها رابطًا جديدًا. اطلب منه الرابط مرة أخرى.', 'The owner stopped sharing the board or made a new link for it. Ask them for the link again.')}
    >
      {!embed && (
        <LinkButton href="/new" prefetch={false} variant="primary" size="l">{t('ابدأ لوحة لك', 'Start your own board')}</LinkButton>
      )}
    </MessagePage>
  );
}
