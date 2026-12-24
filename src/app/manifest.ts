import type { MetadataRoute } from 'next';

/** Members in another language. Newer than Next's types; browsers that do not know them use the Arabic ones. */
type Localized<Name extends string> = {
  [Key in `${Name}_localized`]: Record<string, { value: string; lang: string; dir: 'ltr' | 'rtl' }>;
};

const en = (value: string) => ({ en: { value, lang: 'en', dir: 'ltr' as const } });
const png = (file: string, size: number) => ({ src: `/icons/${file}-${size}.png`, sizes: `${size}x${size}`, type: 'image/png' });

type Shortcut = NonNullable<MetadataRoute.Manifest['shortcuts']>[number] & Localized<'name'>;

const shortcuts: Shortcut[] = [
  { name: 'لوحة جديدة', name_localized: en('New board'), url: '/new', icons: [png('new', 96)] },
  { name: 'لوحاتي', name_localized: en('My boards'), url: '/boards', icons: [png('boards', 96)] },
];

const app: MetadataRoute.Manifest & Localized<'name' | 'short_name' | 'description'> = {
  id: '/',
  start_url: '/boards?source=pwa',
  scope: '/',
  lang: 'ar',
  dir: 'rtl',
  name: 'رسم حُر',
  name_localized: en('freedraw'),
  short_name: 'رسم حُر',
  short_name_localized: en('freedraw'),
  description: 'سبورة عربية بخط اليد: ارسم أفكارك ومخططاتك، واحفظها، وشاركها برابط. تعمل بلا إنترنت.',
  description_localized: en('A hand-drawn whiteboard: sketch ideas and flows, keep them, share them with a link. Works offline.'),
  display: 'standalone',
  // Also the splash screen, so it is plain paper.
  background_color: '#ffffff',
  theme_color: '#ffffff',
  categories: ['productivity', 'education', 'graphics'],
  icons: [
    { ...png('icon', 192), purpose: 'any' },
    { ...png('icon', 512), purpose: 'any' },
    { ...png('maskable', 512), purpose: 'maskable' },
    { ...png('monochrome', 512), purpose: 'monochrome' },
  ],
  shortcuts,
  screenshots: [
    { src: '/screens/board-wide.png', sizes: '1440x900', type: 'image/png', form_factor: 'wide', label: 'لوحة مرسومة بخط اليد' },
    { src: '/screens/boards-wide.png', sizes: '1440x900', type: 'image/png', form_factor: 'wide', label: 'كل لوحاتك في مكان واحد' },
    { src: '/screens/board-narrow.png', sizes: '780x1688', type: 'image/png', form_factor: 'narrow', label: 'ارسم على هاتفك' },
    { src: '/screens/boards-narrow.png', sizes: '780x1688', type: 'image/png', form_factor: 'narrow', label: 'كل لوحاتك في مكان واحد' },
  ],
  file_handlers: [{ action: '/open', accept: { 'application/x-freedraw+json': ['.freedraw'] } }],
  // Answered by the service worker, see receive() in public/sw.js.
  share_target: {
    action: '/share-target',
    method: 'POST',
    enctype: 'multipart/form-data',
    params: {
      title: 'title',
      text: 'text',
      url: 'url',
      files: [{ name: 'files', accept: ['image/png', 'image/jpeg', 'image/webp', 'application/pdf', '.pdf', '.freedraw'] }],
    },
  },
  // A file opens in a window of its own on a computer and never replaces the board being drawn.
  launch_handler: { client_mode: 'auto' },
};

export default function manifest(): MetadataRoute.Manifest {
  return app;
}
