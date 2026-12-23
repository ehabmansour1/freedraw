import type { Metadata } from 'next';
import { preload } from 'react-dom';
import type { Lang } from '@/engine/types';
import { publicUrl } from '@/pwa/public-url';
import { Landing } from './Landing';

/** The home page has an address for each language, so that search engines find both. */

const PATHS: Record<Lang, string> = { ar: '/', en: '/en' };

const TITLE: Record<Lang, string> = {
  ar: 'رسم حُر: سبورة عربية بخط اليد',
  en: 'freedraw: a hand-drawn whiteboard in Arabic and English',
};
const ABOUT: Record<Lang, string> = {
  ar: 'ارسم مخططاتك وخرائط عملك وملاحظاتك على ورق منقّط، بالعربية من اليمين إلى اليسار، وشاركها برابط. مجانية، تعمل بلا إنترنت ولا تحتاج حسابًا.',
  en: 'Sketch processes, maps and notes on dotted paper, in Arabic and in English, and share them with a link. Free, works offline, no account needed.',
};

export const homeMetadata = (lang: Lang): Metadata => ({
  title: { absolute: TITLE[lang] },
  description: ABOUT[lang],
  alternates: { canonical: PATHS[lang], languages: { ...PATHS, 'x-default': PATHS.ar } },
  openGraph: {
    type: 'website',
    url: PATHS[lang],
    siteName: lang === 'ar' ? 'رسم حُر' : 'freedraw',
    title: TITLE[lang],
    description: ABOUT[lang],
    locale: lang === 'ar' ? 'ar' : 'en',
    alternateLocale: lang === 'ar' ? 'en' : 'ar',
  },
});

/* What the first screen is written with. */
const FONTS: Record<Lang, string[]> = {
  ar: ['aref-ruqaa-arabic-700-normal', 'tajawal-arabic-400-normal', 'tajawal-arabic-500-normal'],
  en: ['patrick-hand-latin-400-normal', 'tajawal-latin-400-normal', 'tajawal-latin-500-normal'],
};

export function HomePage({ lang }: { lang: Lang }) {
  for (const name of FONTS[lang]) preload(`/fonts/${name}.woff2`, { as: 'font', type: 'font/woff2', crossOrigin: 'anonymous' });
  const site = publicUrl();
  const facts = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: lang === 'ar' ? 'رسم حُر' : 'freedraw',
    alternateName: lang === 'ar' ? 'freedraw' : 'رسم حُر',
    description: ABOUT[lang],
    url: `${site}${PATHS[lang]}`,
    image: `${site}/icons/icon-512.png`,
    applicationCategory: 'DesignApplication',
    operatingSystem: 'Web, Windows, macOS, Linux, Android, iOS',
    inLanguage: ['ar', 'en'],
    isAccessibleForFree: true,
    offers: { '@type': 'Offer', price: 0, priceCurrency: 'USD' },
  };
  return (
    <>
      {/* Escaped, so that no text could ever end the script early. */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(facts).replaceAll('<', '\\u003c') }} />
      <Landing />
    </>
  );
}
