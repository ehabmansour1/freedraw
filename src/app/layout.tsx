import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { uiFont } from '@/app/ui-font';
import { Toaster } from '@/components';
import { I18nProvider } from '@/i18n';
import { publicUrl } from '@/pwa/public-url';
import { PwaHost } from '@/pwa/PwaHost';
import './globals.css';

export const metadata: Metadata = {
  metadataBase: new URL(publicUrl()),
  title: { default: 'رسم حُر · freedraw: سبورة عربية مرسومة باليد', template: '%s · رسم حُر' },
  description:
    'سبورة بيضاء عربية بخط اليد: ارسم مخططاتك وخرائط عملك وملاحظاتك، احفظها، وشاركها برابط. مجانية وتعمل بلا إنترنت.',
  applicationName: 'رسم حُر',
  appleWebApp: { capable: true, title: 'رسم حُر', statusBarStyle: 'default' },
  formatDetection: { telephone: false, email: false, address: false },
  verification: { google: 'R78x2ldok2R9fJaz2sFjHQEnyGhyUybysT8Qr_VBOAE' },
};

export const viewport: Viewport = {
  // Light is the default on every device; lib/theme.ts follows the theme somebody chose.
  themeColor: '#ffffff',
  viewportFit: 'cover',
  // The keyboard of a phone makes the visible part smaller, not the page: the text editor listens for that.
  interactiveWidget: 'resizes-visual',
};

/**
 * Runs before the first paint: sets language, direction and theme from the last
 * visit. Pages are prerendered in Arabic, so English readers see nothing until
 * React has switched the text, instead of a flash of Arabic.
 */
const BOOT = `(function(){var d=document.documentElement;try{
var en=location.pathname==='/en',l=en||localStorage.getItem('lang')==='en'?'en':'ar';
d.lang=l;d.dir=l==='ar'?'rtl':'ltr';if(l==='en'&&!en)d.dataset.pendingLang='';
var t=localStorage.getItem('theme');
if(t==='system')t=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';
d.dataset.theme=t||'light'}catch(e){}})()`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ar" dir="rtl" data-theme="light" className={uiFont} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: BOOT }} />
      </head>
      <body>
        <I18nProvider>
          {children}
          <Toaster />
          <PwaHost />
        </I18nProvider>
      </body>
    </html>
  );
}
