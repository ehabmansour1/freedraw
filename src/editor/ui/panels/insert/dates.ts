import type { Bi, Lang } from '@/engine/types';

/**
 * Today's date in words. Calendar and digits are always pinned: the plain
 * locale would decide them by country, so the same board would differ by reader.
 */

export type Calendar = 'gregorian' | 'hijri';

const LOCALE: Record<Calendar, Record<Lang, string>> = {
  gregorian: { ar: 'ar-u-ca-gregory-nu-latn', en: 'en-GB-u-ca-gregory-nu-latn' },
  hijri: { ar: 'ar-SA-u-ca-islamic-umalqura-nu-latn', en: 'en-GB-u-ca-islamic-umalqura-nu-latn' },
};

function write(time: Date, calendar: Calendar, lang: Lang): string {
  const format = new Intl.DateTimeFormat(LOCALE[calendar][lang], { day: 'numeric', month: 'long', year: 'numeric' });
  // Browsers disagree on the order and on the era, so only the three numbers and names are taken.
  const parts = format.formatToParts(time);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? '';
  const era = calendar === 'hijri' ? (lang === 'ar' ? ' هـ' : ' AH') : '';
  return `${get('day')} ${get('month')} ${get('year')}${era}`;
}

export const dateIn = (calendar: Calendar, time: Date): Bi => ({ ar: write(time, calendar, 'ar'), en: write(time, calendar, 'en') });

/** "14 رجب 1448 هـ الموافق 23 ديسمبر 2026" */
export function bothDates(time: Date): Bi {
  const g = dateIn('gregorian', time);
  const h = dateIn('hijri', time);
  return { ar: `${h.ar} الموافق ${g.ar}`, en: `${g.en} (${h.en})` };
}
