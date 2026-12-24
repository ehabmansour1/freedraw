import localFont from 'next/font/local';

/**
 * The font of the interface where its files are there: Thmanyah Sans,
 * © thmanyah Publishing and Distribution. Its licence wants it inside the built
 * app and unchanged, so the files are neither in public/ nor cut into subsets.
 */
const thmanyah = localFont({
  src: [
    { path: './thmanyah/thmanyahsans-Regular.woff2', weight: '400' },
    { path: './thmanyah/thmanyahsans-Medium.woff2', weight: '500' },
    { path: './thmanyah/thmanyahsans-Bold.woff2', weight: '700' },
  ],
  variable: '--font-thmanyah',
});

/** Class of the <html> element: sets --font-thmanyah, which globals.css puts first. */
export const uiFont: string | undefined = thmanyah.variable;

/** The layout has asked for every weight already. */
export function preloadUiFont() {}
