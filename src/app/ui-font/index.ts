import { preload } from 'react-dom';
import type { Lang } from '@/engine/types';
import './plex.css';

/**
 * The font of the interface: IBM Plex Sans Arabic. A build that has the files
 * of Thmanyah takes thmanyah.ts in place of this file, see next.config.ts. That
 * works by the name of the import, so it has to be '@/app/ui-font' everywhere.
 */

/** Class of the <html> element. */
export const uiFont: string | undefined = undefined;

/* What the first screen is written with. */
const FIRST: Record<Lang, string[]> = {
  ar: ['arabic-700', 'arabic-400', 'arabic-500'],
  en: ['latin-700', 'latin-400', 'latin-500'],
};

export function preloadUiFont(lang: Lang) {
  for (const name of FIRST[lang]) {
    preload(`/fonts/ibm-plex-sans-arabic-${name}-normal.woff2`, { as: 'font', type: 'font/woff2', crossOrigin: 'anonymous' });
  }
}
