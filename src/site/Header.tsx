'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { Logo } from '@/components/Logo';
import { useI18n } from '@/i18n';
import { AccountMenu } from './AccountMenu';
import s from './Header.module.css';

/** Top of every page around the editor. `home` is the page that offers signing in by itself. */
export function Header({ children, home }: { children?: ReactNode; home?: boolean }) {
  const { lang, t } = useI18n();
  return (
    <header className={s.bar}>
      <Link href={lang === 'ar' ? '/' : '/en'} className={s.logo} aria-label={t('رسم حُر، الصفحة الرئيسية', 'freedraw, home page')}>
        <Logo size={34} />
      </Link>
      <div className={s.end}>
        {children}
        <AccountMenu home={home} />
      </div>
    </header>
  );
}
