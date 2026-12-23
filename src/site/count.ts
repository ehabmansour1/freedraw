import type { Lang } from '@/engine/types';

/** Arabic counts in four ways: لوحة، لوحتان، 3 لوحات، 11 لوحة. */
export interface Counted {
  ar: readonly [one: string, two: string, few: string, many: string];
  en: readonly [one: string, many: string];
}

const rules = new Intl.PluralRules('ar');

export function counted(n: number, lang: Lang, noun: Counted): string {
  if (lang === 'en') return `${n} ${n === 1 ? noun.en[0] : noun.en[1]}`;
  if (n === 1) return noun.ar[0];
  if (n === 2) return noun.ar[1];
  return `${n} ${rules.select(n) === 'few' ? noun.ar[2] : noun.ar[3]}`;
}

/** As the subject: نُقلت لوحتان. */
export const BOARDS: Counted = { ar: ['لوحة واحدة', 'لوحتان', 'لوحات', 'لوحة'], en: ['board', 'boards'] };
/** After a verb with its own subject or a preposition: أضفنا لوحتين، في لوحتين. */
export const BOARDS_OBJECT: Counted = { ...BOARDS, ar: ['لوحة واحدة', 'لوحتين', 'لوحات', 'لوحة'] };

/** After بعد: بعد يومين، بعد 12 يومًا. */
export const DAYS: Counted = { ar: ['يوم واحد', 'يومين', 'أيام', 'يومًا'], en: ['day', 'days'] };

/* After بعد and انتظر, so the dual takes its accusative form. */
const SECONDS: Counted = { ar: ['ثانية', 'ثانيتين', 'ثوانٍ', 'ثانية'], en: ['second', 'seconds'] };
const MINUTES: Counted = { ar: ['دقيقة', 'دقيقتين', 'دقائق', 'دقيقة'], en: ['minute', 'minutes'] };

/** "42 ثانية", "15 دقيقة". Rounded up, so waiting that long is always enough. */
export const waitTime = (seconds: number, lang: Lang) =>
  seconds < 90 ? counted(Math.max(1, Math.ceil(seconds)), lang, SECONDS) : counted(Math.ceil(seconds / 60), lang, MINUTES);
