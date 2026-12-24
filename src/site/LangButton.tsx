'use client';

import { Button } from '@/components/Button';
import { useI18n } from '@/i18n';

/** The other language, in its own words. For pages that people reach from outside, without a menu. */
export function LangButton() {
  const { lang, setLang } = useI18n();
  const other = lang === 'ar' ? 'en' : 'ar';
  return (
    <Button variant="ghost" lang={other} onClick={() => setLang(other)}>
      {other === 'en' ? 'English' : 'العربية'}
    </Button>
  );
}
