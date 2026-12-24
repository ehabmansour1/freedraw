import type { Lang } from '@/engine/types';

/** The language an address asks for: /s/<token>?lang=en. Anything else in its place counts as nothing. */
export const langOf = (value: unknown): Lang | undefined => (value === 'ar' || value === 'en' ? value : undefined);

/** The same link for readers of one language. Without one the board opens in its own. */
export const linkIn = (url: string, lang: Lang | undefined): string => (lang ? `${url}?lang=${lang}` : url);
