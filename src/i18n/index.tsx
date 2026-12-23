'use client';

import { usePathname } from 'next/navigation';
import { createContext, useContext, useEffect, useMemo, useSyncExternalStore, type ReactNode } from 'react';
import type { Lang } from '@/engine/types';

export interface I18n {
  lang: Lang;
  dir: 'rtl' | 'ltr';
  /** Both languages are written where they are used: t('حفظ', 'Save'). */
  t: (ar: string, en: string) => string;
  setLang: (lang: Lang) => void;
}

const KEY = 'lang';
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};

function stored(): Lang {
  try {
    return localStorage.getItem(KEY) === 'en' ? 'en' : 'ar';
  } catch {
    return 'ar';
  }
}

function chosenBefore(): boolean {
  try {
    return localStorage.getItem(KEY) !== null;
  } catch {
    return true;
  }
}

export function setLang(lang: Lang) {
  try {
    localStorage.setItem(KEY, lang);
  } catch {
    /* private mode: the choice lasts until the page closes */
  }
  listeners.forEach((fn) => fn());
}

const make = (lang: Lang): I18n => ({
  lang,
  dir: lang === 'ar' ? 'rtl' : 'ltr',
  t: (ar, en) => (lang === 'ar' ? ar : en),
  setLang,
});

const Ctx = createContext<I18n>(make('ar'));

/** Address of the English home page. It is English whatever was chosen before, like the boot script says. */
const ENGLISH = '/en';

/** `fixed` pins the language of a part of the page. */
export function I18nProvider({ children, fixed }: { children: ReactNode; fixed?: Lang }) {
  const chosen = useSyncExternalStore(subscribe, stored, () => 'ar' as Lang);
  const path = usePathname();
  const lang = fixed ?? (path === ENGLISH ? 'en' : chosen);
  const value = useMemo(() => make(lang), [lang]);
  useEffect(() => {
    const root = document.documentElement;
    root.lang = value.lang;
    root.dir = value.dir;
    delete root.dataset.pendingLang;
  }, [value]);
  useEffect(() => {
    // Whoever arrives at the English page first wants the rest of the app in English, too.
    if (path === ENGLISH && !chosenBefore()) setLang('en');
  }, [path]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useI18n = () => useContext(Ctx);

/* Calendar and digits are always explicit: plain "ar-SA" would give Hijri dates. */
const LOCALE: Record<Lang, string> = { ar: 'ar-u-ca-gregory-nu-latn', en: 'en-GB' };

export const formatDate = (time: number | Date, lang: Lang) =>
  new Intl.DateTimeFormat(LOCALE[lang], { day: 'numeric', month: 'long', year: 'numeric' }).format(time);

const STEPS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', 31_536_000],
  ['month', 2_592_000],
  ['week', 604_800],
  ['day', 86_400],
  ['hour', 3_600],
  ['minute', 60],
];

export function formatAgo(time: number, lang: Lang, now = Date.now()) {
  const sec = Math.round((time - now) / 1000);
  const rtf = new Intl.RelativeTimeFormat(LOCALE[lang], { numeric: 'auto' });
  for (const [unit, size] of STEPS) if (Math.abs(sec) >= size) return rtf.format(Math.round(sec / size), unit);
  return lang === 'ar' ? 'الآن' : 'just now';
}
