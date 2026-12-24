'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { isNewAccount, welcomeBoards } from '@/board/guest-boards';
import { LinkButton, Spinner, toast } from '@/components';
import { useI18n } from '@/i18n';
import { signIn, useSession } from '@/lib/auth-client';
import { ask } from '@/site/ask';
import { LangButton } from '@/site/LangButton';
import { HOME, nextPath, type LoginMode } from '@/site/next-path';
import { RecoveryCode } from '@/site/RecoveryCode';
import { LoginFrame } from './LoginFrame';
import { RecoverForm } from './RecoverForm';
import { ResetForm } from './ResetForm';
import { SignForm } from './SignForm';
import { WaitingBoards } from './WaitingBoards';
import s from './login.module.css';

const MODES: readonly string[] = ['up', 'recover', 'reset'] satisfies LoginMode[];

/** Pages that make no sense without an account. */
const NEEDS_ACCOUNT = /^\/(?:account|connect)(?:[/?#]|$)/;
/** A board that somebody signs in from wants to go along, which its own page sees to by coming here. */
const BOARD = /^\/d\/([A-Za-z0-9_-]{1,40})(?:[/?#]|$)/;

export function LoginPage() {
  const i18n = useI18n();
  const { t } = i18n;
  const router = useRouter();
  const query = useSearchParams();
  const { data: session } = useSession();
  const [email, setEmail] = useState('');
  const [entering, setEntering] = useState(false);
  /** The next recovery code: shown before going on, because it cannot be shown later. */
  const [code, setCode] = useState<string | null>(null);
  const entered = useRef(false);

  const asked = query.get('mode') ?? '';
  const mode = (MODES.includes(asked) ? asked : 'in') as LoginMode;
  const next = nextPath(query.get('next'));
  const meant = BOARD.exec(next)?.[1];
  // A mailed link works on a device that is still signed in, too.
  const stay = mode === 'reset' || code !== null;

  const enter = async (isNew: boolean) => {
    if (entered.current) return;
    entered.current = true;
    setEntering(true);
    await welcomeBoards(i18n, { isNew, meant });
    router.replace(next);
  };

  /** Also runs for people who come here signed in, and on the way back from Google. */
  const onSession = useEffectEvent(() => void enter(session !== null && isNewAccount(session)));
  const ready = session !== null && !stay;
  useEffect(() => {
    if (ready) onSession();
  }, [ready]);

  const recovered = async (login: { email: string; password: string; code: string }) => {
    setCode(login.code);
    const { failure } = await ask((options) => signIn.email({ email: login.email, password: login.password }, options));
    // The password is changed either way; without a session the sign-in form is the next step.
    if (failure) router.replace('/login');
  };

  if (entering && !stay) {
    return (
      <LoginFrame>
        <div className={s.moving} role="status">
          <Spinner size={30} />
          {t('نجهّز لوحاتك', 'Getting your boards ready')}
        </div>
      </LoginFrame>
    );
  }

  const guestPath = NEEDS_ACCOUNT.test(next) ? HOME : next;
  return (
    <>
      <LoginFrame
        aside={mode === 'in' || mode === 'up' ? <WaitingBoards mode={mode} meant={meant} /> : undefined}
        below={
          <div className={s.below}>
            <LangButton />
            <LinkButton href={guestPath} variant="ghost">
              {t('تابع بدون حساب', 'Continue without an account')}
            </LinkButton>
            <p>
              {t('الحساب يحفظ لوحاتك ويفتحها على كل أجهزتك.', 'An account keeps your boards and opens them on all your devices.')}{' '}
              <Link href="/privacy">{t('الخصوصية', 'Privacy')}</Link>
            </p>
          </div>
        }
      >
        {mode === 'recover' ? (
          <RecoverForm next={next} email={email} onEmail={setEmail} onRecovered={recovered} />
        ) : mode === 'reset' ? (
          <ResetForm
            token={query.get('token')}
            onDone={() => {
              toast(t('تغيّرت كلمة المرور. سجّل دخولك بها.', 'The password is changed. Sign in with it.'), { tone: 'ok' });
              router.replace('/login');
            }}
          />
        ) : (
          <SignForm mode={mode} next={next} email={email} onEmail={setEmail} onDone={() => void enter(mode === 'up')} />
        )}
      </LoginFrame>
      <RecoveryCode code={code} email={email} onDone={() => setCode(null)} />
    </>
  );
}
