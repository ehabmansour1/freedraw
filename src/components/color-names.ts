import type { Bi } from '@/engine/types';

/** Spoken names of the colours in the palettes of engine/theme.ts. */
const NAMES: Record<string, Bi> = {
  '#1e1e1e': { ar: 'أسود', en: 'Black' },
  '#e03131': { ar: 'أحمر', en: 'Red' },
  '#f08c00': { ar: 'برتقالي', en: 'Orange' },
  '#2f9e44': { ar: 'أخضر', en: 'Green' },
  '#1971c2': { ar: 'أزرق', en: 'Blue' },
  '#6741d9': { ar: 'بنفسجي', en: 'Violet' },
  '#c2255c': { ar: 'وردي غامق', en: 'Deep pink' },
  '#868e96': { ar: 'رمادي', en: 'Grey' },
  '#ffffff': { ar: 'أبيض', en: 'White' },
  '#ffc9c9': { ar: 'أحمر فاتح', en: 'Light red' },
  '#ffec99': { ar: 'أصفر فاتح', en: 'Light yellow' },
  '#b2f2bb': { ar: 'أخضر فاتح', en: 'Light green' },
  '#a5d8ff': { ar: 'أزرق فاتح', en: 'Light blue' },
  '#d0bfff': { ar: 'بنفسجي فاتح', en: 'Light violet' },
  '#fcc2d7': { ar: 'وردي فاتح', en: 'Light pink' },
  '#dee2e6': { ar: 'رمادي فاتح', en: 'Light grey' },
};

/** The colour's name, or its code when it has none. */
export const colorName = (hex: string, t: (ar: string, en: string) => string) => {
  const name = NAMES[hex.toLowerCase()];
  return name ? t(name.ar, name.en) : hex.toUpperCase();
};
