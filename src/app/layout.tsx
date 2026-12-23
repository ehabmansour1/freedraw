import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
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
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#1b1c1f' },
  ],
  viewportFit: 'cover',
  interactiveWidget: 'overlays-content',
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
if(!t||t==='system')t=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';
d.dataset.theme=t}catch(e){}})()`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ar" dir="rtl" data-theme="light" suppressHydrationWarning>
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
