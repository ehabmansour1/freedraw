'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button, LinkButton, toast } from '@/components';
import { useI18n } from '@/i18n';
import { useOnline } from '@/pwa';
import { MessagePage } from '@/pwa/MessagePage';
import { counted } from '@/site/count';
import { loginPath } from '@/site/next-path';
import { unsentGuestWork, type UnsentWork } from '@/sync/boards';
import type { Problem } from '@/sync/session';
import { langOf } from './link-lang';
import { ELEMENTS } from './nouns';
import { greetIn } from './view-lang';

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
          <LinkButton href={loginPath('in', `/d/${boardId}${location.search}`)} variant="primary" size="l">{t('تسجيل الدخول', 'Sign in')}</LinkButton>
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
  const work = useUnsentWork(!embed);
  if (work) return <LeftBehind work={work} />;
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

const LINK = /^\/s\/([\w-]+)/;

/** The page of a dead link gets nothing but its address: what was drawn behind that link and never arrived. */
function useUnsentWork(wanted: boolean): UnsentWork | null {
  const token = LINK.exec(usePathname())?.[1];
  const [work, setWork] = useState<UnsentWork | null>(null);
  useEffect(() => {
    if (!wanted || !token) return;
    let live = true;
    const lang = langOf(new URLSearchParams(location.search).get('lang'));
    if (lang) void greetIn(lang);
    void unsentGuestWork(token).then((found) => live && setWork(found));
    return () => {
      live = false;
    };
  }, [wanted, token]);
  return work;
}

/** The board is out of reach, but what a guest added without a connection is still here. */
function LeftBehind({ work }: { work: UnsentWork }) {
  const { t, lang } = useI18n();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      router.push(`/d/${await work.save()}`);
    } catch {
      setBusy(false);
      toast(t('تعذّر حفظ اللوحة. حاول مرة أخرى.', 'The board could not be saved. Try again.'), { tone: 'error' });
    }
  };
  return (
    <MessagePage
      art="missing"
      title={t('الرابط لم يعد يعمل', 'This link no longer works')}
      text={t(
        `أوقف صاحب اللوحة مشاركتها قبل أن يصل إليها كل ما رسمته. بقي على هذا الجهاز ${counted(work.count, lang, ELEMENTS)} مع آخر نسخة رأيتها من اللوحة.`,
        `The owner stopped sharing the board before everything you drew had reached it. This device still has ${counted(work.count, lang, ELEMENTS)} of yours, together with the board as you last saw it.`,
      )}
    >
      <Button variant="primary" size="l" busy={busy} onClick={() => void save()}>{t('احفظ ما رسمته لوحةً جديدة', 'Save what you drew as a new board')}</Button>
      <LinkButton href="/new" prefetch={false} size="l">{t('ابدأ لوحة لك', 'Start your own board')}</LinkButton>
    </MessagePage>
  );
}
