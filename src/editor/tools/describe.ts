import type { ElType, Lang } from '@/engine/types';
import { nameOf } from '../ui/panels/shared/texts';
import { getEl, type EditorState } from '../store';

/** The selection in words, for screen readers. */

const TYPES: Record<ElType, [ar: string, en: string]> = {
  shape: ['شكل', 'Shape'],
  note: ['ملاحظة', 'Note'],
  text: ['نص', 'Text'],
  pen: ['رسم بالقلم', 'Ink'],
  line: ['خط', 'Line'],
  image: ['صورة', 'Image'],
  frame: ['إطار', 'Frame'],
  legend: ['مفتاح الرموز', 'Legend'],
  timeline: ['خط زمني', 'Timeline'],
  table: ['جدول', 'Table'],
};

const plural = new Intl.PluralRules('ar');

function countAr(n: number): string {
  switch (plural.select(n)) {
    case 'two':
      return 'عنصران محددان';
    case 'few':
      return `${n} عناصر محددة`;
    case 'many':
      return `${n} عنصرًا محددًا`;
    default:
      return `${n} عنصر محدد`;
  }
}

export function describe(s: EditorState, lang: Lang): string {
  const count = s.selection.length;
  if (count > 1) return lang === 'ar' ? countAr(count) : `${count} elements selected`;
  const el = count ? getEl(s, s.selection[0]) : undefined;
  if (!el) return '';
  const type = TYPES[el.type][lang === 'ar' ? 0 : 1];
  const name = nameOf(el, s.viewLang).slice(0, 80);
  const locked = el.locked ? (lang === 'ar' ? '، مقفل' : ', locked') : '';
  return lang === 'ar' ? `محدد: ${type}${name && `، ${name}`}${locked}` : `Selected: ${type}${name && `, ${name}`}${locked}`;
}
