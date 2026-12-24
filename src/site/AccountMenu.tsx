'use client';

import { CircleUserRound, LayoutGrid, LogOut, Settings2, Sparkles } from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import type { MenuItem } from '@/components';
import { LinkButton } from '@/components/Button';
import { IconButton } from '@/components/IconButton';
import { Menu } from '@/components/Menu';
import { useI18n } from '@/i18n';
import { useSession } from '@/lib/auth-client';
import { useAccount } from '@/sync/account';
import { loginPath } from './next-path';
import { usePreferenceItems } from './preferences';
import { useSignOut } from './sign-out';
import s from './Header.module.css';

/** The account of whoever is signed in; for everybody else the way in, and language and theme. */
export function AccountMenu({ home }: { home?: boolean }) {
  const { t } = useI18n();
  const router = useRouter();
  const path = usePathname();
  const { data, isPending, error } = useSession();
  const { account } = useAccount();
  const preferences = usePreferenceItems();
  const signOut = useSignOut();
  // Without an answer from the server, the account this device remembers is still the account.
  const who = data ? data.user.name || data.user.email : isPending || error ? account?.name : undefined;
  if (isPending && !who) return null;

  if (!who) {
    // From the home pages people sign in to get to their boards, not to come back.
    const next = path === '/boards' || path === '/account' ? path : undefined;
    return (
      <>
        {!home && <LinkButton href={loginPath('in', next)}>{t('سجّل دخولك', 'Sign in')}</LinkButton>}
        <Menu align="end" items={preferences} trigger={<IconButton label={t('اللغة والورق', 'Language and paper')} icon={<Settings2 />} />} />
      </>
    );
  }

  const items: MenuItem[] = [
    { id: 'boards', label: t('لوحاتي', 'My boards'), icon: <LayoutGrid />, onSelect: () => router.push('/boards') },
    { id: 'account', label: t('حسابي', 'My account'), icon: <CircleUserRound />, onSelect: () => router.push('/account') },
    { id: 'ai', label: t('ربط مساعد ذكي', 'Connect an AI assistant'), icon: <Sparkles />, onSelect: () => router.push('/ai') },
    { separator: true },
    ...preferences,
    { separator: true },
    { id: 'out', label: t('تسجيل الخروج', 'Sign out'), icon: <LogOut />, onSelect: () => signOut.start() },
  ];
  return (
    <>
      <Menu
        align="end"
        items={items}
        trigger={
          <IconButton
            label={t(`حساب ${who}`, `Account of ${who}`)}
            icon={
              <span className={s.avatar} aria-hidden="true">
                {[...who][0].toUpperCase()}
              </span>
            }
          />
        }
      />
      {signOut.dialog}
    </>
  );
}
