'use client';

import { Languages, MonitorCog, Moon, Presentation, Sun } from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import type { MenuItem } from '@/components';
import { useI18n } from '@/i18n';
import type { Lang } from '@/engine/types';
import { useTheme, type ThemeChoice } from '@/lib/theme';

/** Language and theme, the same choices in the menu at the top and in the footer. */

export const LANGS: readonly { value: Lang; label: string }[] = [
  { value: 'ar', label: 'العربية' },
  { value: 'en', label: 'English' },
];

const HOMES: Record<Lang, string> = { ar: '/', en: '/en' };

/** The home page has an address for each language; every other page changes in place. */
export function useSwitchLang(): (lang: Lang) => void {
  const { setLang } = useI18n();
  const path = usePathname();
  const router = useRouter();
  return (lang) => {
    setLang(lang);
    if (Object.values(HOMES).includes(path)) router.push(HOMES[lang], { scroll: false });
  };
}

export function useThemes(): readonly { value: ThemeChoice; label: string; icon: React.ReactNode }[] {
  const { t } = useI18n();
  return [
    { value: 'system', label: t('مثل الجهاز', 'Same as the device'), icon: <MonitorCog /> },
    { value: 'light', label: t('ورق أبيض', 'White paper'), icon: <Sun /> },
    { value: 'dark', label: t('ورق داكن', 'Dark paper'), icon: <Moon /> },
    { value: 'chalk', label: t('سبورة خضراء', 'Green chalkboard'), icon: <Presentation /> },
  ];
}

export function usePreferenceItems(): MenuItem[] {
  const { t, lang } = useI18n();
  const switchLang = useSwitchLang();
  const { choice, setTheme } = useTheme();
  const themes = useThemes();
  return [
    {
      id: 'lang',
      // In both languages, so that whoever lands on the wrong one can find it.
      label: t('اللغة · Language', 'Language · اللغة'),
      icon: <Languages />,
      items: LANGS.map(({ value, label }) => ({ id: value, label, checked: lang === value, onSelect: () => switchLang(value) })),
    },
    {
      id: 'theme',
      label: t('الورق', 'Paper'),
      icon: themes.find((o) => o.value === choice)!.icon,
      items: themes.map(({ value, label, icon }) => ({ id: value, label, icon, checked: choice === value, onSelect: () => setTheme(value) })),
    },
  ];
}
