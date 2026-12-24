'use client';

import { Check, Laptop, ShieldQuestion, X } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Alert } from '@/app/login/Alert';
import { LoginFrame } from '@/app/login/LoginFrame';
import login from '@/app/login/login.module.css';
import { Button, Spinner, Switch } from '@/components';
import { useI18n } from '@/i18n';
import { useSession } from '@/lib/auth-client';
import { askApi } from '@/site/ask';
import { authMessage, type AuthFailure } from '@/site/auth-messages';
import { LangButton } from '@/site/LangButton';
import { useLoaded } from '@/site/use-loaded';
import type { AppInfo } from '@/sync/types';
import { RefusedMessage } from './RefusedMessage';
import { askAgain, readRequest, scopesFor, type AccessRequest } from './request';
import s from './connect.module.css';

/** An AI app wants to work on the boards of whoever is signed in. */
export function ConnectPage() {
  const query = useSearchParams();
  const request = readRequest(query);
  if (!request) return <RefusedMessage />;
  return <Question request={request} query={query} />;
}

function Question({ request, query }: { request: AccessRequest; query: URLSearchParams }) {
  const { t, lang } = useI18n();
  const router = useRouter();
  const { data: session, isPending, error } = useSession();
  const { answer, reload } = useLoaded(() => {
    const about = new URLSearchParams({ app: request.app, redirect: request.redirect });
    return askApi<AppInfo>('GET', `/api/connections/app?${about}`);
  });
  const [canEdit, setCanEdit] = useState(request.wantsEdit);
  const [busy, setBusy] = useState<'yes' | 'no' | null>(null);
  const [failure, setFailure] = useState<AuthFailure | null>(null);
  /** Set once the answer is on its way: a program on the device may not take over this page. */
  const [next, setNext] = useState<string | null>(null);

  // Signed out in the meantime, in another tab.
  const guest = !session && !isPending && !error;
  useEffect(() => {
    if (guest) router.replace(`/connect/start?${query}`);
  }, [guest, router, query]);

  const decide = async (accept: boolean) => {
    setBusy(accept ? 'yes' : 'no');
    setFailure(null);
    const { data, failure } = await askApi<{ url: string }>('POST', '/api/auth/oauth2/consent', {
      accept, scope: scopesFor(request, canEdit), oauth_query: query.toString(),
    });
    setBusy(null);
    if (failure) return setFailure(failure);
    setNext(data.url);
    location.assign(data.url);
  };

  const title = t('ربط تطبيق', 'Connect an app');
  const app = answer?.data;
  if (answer?.failure?.status === 404) return <RefusedMessage />;
  if (!app || !session) {
    return (
      <LoginFrame title={title}>
        <div className={login.moving} role="status">
          {answer?.failure ? (
            <>
              {authMessage(answer.failure, lang)}
              <Button onClick={reload}>{t('إعادة المحاولة', 'Try again')}</Button>
            </>
          ) : (
            <Spinner size={30} />
          )}
        </div>
      </LoginFrame>
    );
  }

  const name = app.name || t('تطبيق بلا اسم', 'An app without a name');
  if (next) {
    return (
      <LoginFrame title={title}>
        <div className={login.moving} role="status">
          <p>{t(`عُد الآن إلى ${name}.`, `Now go back to ${name}.`)}</p>
          <a href={next}>{t('لم يُفتح؟ افتحه من هنا', 'It did not open? Open it here')}</a>
        </div>
      </LoginFrame>
    );
  }

  const can = [
    t('يرى كل لوحاتك ونصوصها ونسخها السابقة', 'It sees all your boards, their text and their earlier versions'),
    ...(canEdit ? [t('ينشئ لوحات ويرسم عليها ويعدّلها ويشاركها برابط', 'It creates boards, draws on them, changes them and shares them with a link')] : []),
  ];
  const cannot = [
    ...(canEdit ? [] : [t('لا يغيّر شيئًا في لوحاتك', 'It changes nothing on your boards')]),
    t('لا يحذف لوحة نهائيًا، ولا يصل إلى كلمة مرورك أو حسابك', 'It cannot delete a board for good, or reach your password or account'),
  ];
  // The answer to a question that waited too long is refused, because its signature has run out.
  const late = failure?.status === 400;
  return (
    <LoginFrame title={title} below={<LangButton />}>
      <div className={login.head}>
        <h1>
          {t('السماح لتطبيق «', 'Allow “')}
          <bdi>{name}</bdi>
          {t('» بالعمل على لوحاتك؟', '” to work on your boards?')}
        </h1>
        <p>
          {t('حسابك: ', 'Your account: ')}
          <bdi className={`ltr ${s.email}`}>{session.user.email}</bdi>
        </p>
      </div>

      <p className={s.source}>
        {app.local ? <Laptop aria-hidden="true" /> : <ShieldQuestion aria-hidden="true" />}
        <span>
          {app.local ? (
            t(
              'هذا برنامج على جهازك، ولا يمكننا التأكد من اسمه. اسمح له فقط إن كنت أنت من بدأ الربط الآن.',
              'This is a program on your device, and its name cannot be checked. Allow it only if you started this yourself just now.',
            )
          ) : (
            <>
              {t('الاسم كتبه التطبيق عن نفسه. موقعه: ', 'The app gave itself this name. Its site: ')}
              <bdi className="ltr">{app.site}</bdi>
            </>
          )}
        </span>
      </p>

      <ul className={s.list}>
        {can.map((text) => (
          <li key={text}>
            <Check aria-hidden="true" className={s.yes} />
            {text}
          </li>
        ))}
        {cannot.map((text) => (
          <li key={text}>
            <X aria-hidden="true" className={s.no} />
            {text}
          </li>
        ))}
      </ul>
      {request.wantsEdit && (
        <Switch
          label={t('السماح له بالتعديل أيضًا', 'Let it make changes, too')}
          hint={t('أطفئه ليرى لوحاتك فقط.', 'Turn this off to let it look only.')}
          checked={canEdit}
          onChange={setCanEdit}
        />
      )}

      <Alert>
        {failure &&
          (late ? (
            <>
              {t('مضى وقت طويل على هذا الطلب.', 'This request has been open for too long.')} <a href={askAgain(query)}>{t('ابدأ من جديد', 'Start again')}</a>
            </>
          ) : (
            authMessage(failure, lang)
          ))}
      </Alert>
      <div className={login.ways}>
        <Button variant="primary" size="l" busy={busy === 'yes'} onClick={() => void decide(true)}>
          {t('السماح', 'Allow')}
        </Button>
        <Button size="l" busy={busy === 'no'} onClick={() => void decide(false)}>
          {t('رفض', 'Refuse')}
        </Button>
      </div>
      <p className={s.note}>
        {t(
          'ما يقرؤه من لوحاتك يصل إلى الشركة التي تشغّله. يمكنك فصله في أي وقت من صفحة حسابك.',
          'What it reads on your boards goes to the company that runs it. You can disconnect it on your account page at any time.',
        )}
      </p>
    </LoginFrame>
  );
}
