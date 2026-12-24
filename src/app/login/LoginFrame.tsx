'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { Island, Logo } from '@/components';
import { useI18n } from '@/i18n';
import { usePageTitle } from '@/site/use-page-title';
import s from './login.module.css';

/** The sheet with the logo and one island. Without content it only holds the place. */
export function LoginFrame({ children, aside, below, title }: { children?: ReactNode; aside?: ReactNode; below?: ReactNode; title?: string }) {
  const { t } = useI18n();
  usePageTitle(title ?? t('تسجيل الدخول', 'Sign in'));
  return (
    <main className={`paper ${s.page}`}>
      <Link href="/" className={s.logo}>
        <Logo size={44} />
      </Link>
      <div className={s.desk}>
        {aside}
        <Island column className={s.island}>
          {children}
        </Island>
      </div>
      {below}
    </main>
  );
}
