'use client';

import Link from 'next/link';
import { Segmented } from '@/components/Segmented';
import { useI18n } from '@/i18n';
import { useTheme } from '@/lib/theme';
import { LANGS, useSwitchLang, useThemes } from './preferences';
import s from './Footer.module.css';

const SOURCE = 'https://github.com/ehabmansour1/freedraw';

export function Footer() {
  const { t, lang } = useI18n();
  const switchLang = useSwitchLang();
  const { choice, setTheme } = useTheme();
  const themes = useThemes();
  return (
    <footer className={s.footer}>
      <nav className={s.links} aria-label={t('روابط', 'Links')}>
        <Link href="/boards">{t('لوحاتي', 'My boards')}</Link>
        <Link href="/ai">{t('اربط مساعدك الذكي', 'Connect your AI assistant')}</Link>
        <Link href="/privacy">{t('الخصوصية', 'Privacy')}</Link>
        <a href={SOURCE}>{t('الشيفرة المصدرية على GitHub', 'Source code on GitHub')}</a>
      </nav>
      <div className={s.choices}>
        <Segmented label={t('اللغة', 'Language')} value={lang} onChange={switchLang} options={LANGS} />
        <Segmented compact label={t('الورق', 'Paper')} value={choice} onChange={setTheme} options={themes} />
      </div>
    </footer>
  );
}
