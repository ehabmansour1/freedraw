import { AlignCenter, AlignLeft, AlignRight, CornerDownRight, Slash, Spline } from 'lucide-react';
import type { ReactNode } from 'react';
import type { Align, Head, Lang, Routing, StrokeStyle } from '@/engine/types';

/** Small pictures for the rows of the style panel. */

const Svg = ({ children, sw = 2 }: { children: ReactNode; sw?: number }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);

/** Thickness on the board, and how thick the line in its button is. */
export const WIDTHS: { value: number; ar: string; en: string; icon: ReactNode }[] = [
  { value: 1.2, ar: 'رفيع', en: 'Thin', icon: <Svg sw={1.4}><path d="M3 12h18" /></Svg> },
  { value: 1.8, ar: 'عادي', en: 'Regular', icon: <Svg sw={2.4}><path d="M3 12h18" /></Svg> },
  { value: 3, ar: 'سميك', en: 'Thick', icon: <Svg sw={4}><path d="M4 12h16" /></Svg> },
  { value: 5, ar: 'عريض', en: 'Bold', icon: <Svg sw={6.5}><path d="M5 12h14" /></Svg> },
];

export const STYLES: { value: StrokeStyle; ar: string; en: string; icon: ReactNode }[] = [
  { value: 'solid', ar: 'متصل', en: 'Solid', icon: <Svg><path d="M3 12h18" /></Svg> },
  { value: 'dashed', ar: 'متقطع', en: 'Dashed', icon: <Svg><path d="M3 12h4M10 12h4M17 12h4" /></Svg> },
  { value: 'dotted', ar: 'منقّط', en: 'Dotted', icon: <Svg sw={2.6}><path d="M4 12h.01M9.3 12h.01M14.6 12h.01M20 12h.01" /></Svg> },
];

export const ROUGHNESS: { value: number; ar: string; en: string; icon: ReactNode }[] = [
  { value: 0, ar: 'خط مستقيم نظيف', en: 'Clean', icon: <Svg><path d="M5 6h14v12H5z" /></Svg> },
  { value: 1, ar: 'مرسوم باليد', en: 'Hand-drawn', icon: <Svg sw={1.7}><path d="M4.6 6.6C9 5.4 14 6.4 19.6 5.6 18.8 9.5 19.8 14 19 18.4 14 17.6 9 18.8 5 18 5.6 14 4.4 10 5 5" /></Svg> },
  { value: 2, ar: 'رسم سريع', en: 'Loose', icon: <Svg sw={1.5}><path d="M3 7.5C9 4.6 15 7.4 21 4.6M19 4c-1.4 5 1.2 10-.4 15M20.4 17C15 19.6 9 16.6 3.4 19.4M5.4 20C6.6 15 3.6 10 5 4.4M4 5.4c5 1.6 11-.6 15.6 1M18 5.6c1 5-.6 9 .8 12.6" /></Svg> },
];

export const HEADS: { value: Head; ar: string; en: string; icon: ReactNode }[] = [
  { value: 'none', ar: 'بلا رأس', en: 'None', icon: <Svg><path d="M3 12h18" /></Svg> },
  { value: 'arrow', ar: 'سهم', en: 'Arrow', icon: <Svg><path d="M3 12h18M14.5 5.5 21 12l-6.5 6.5" /></Svg> },
  { value: 'triangle', ar: 'مثلث', en: 'Triangle', icon: <Svg><path d="M3 12h10" /><path d="M13 6.5 21 12l-8 5.5z" fill="currentColor" /></Svg> },
  { value: 'dot', ar: 'نقطة', en: 'Dot', icon: <Svg><path d="M3 12h11" /><circle cx="17" cy="12" r="3.6" fill="currentColor" /></Svg> },
  { value: 'diamond', ar: 'معيّن', en: 'Diamond', icon: <Svg><path d="M3 12h8" /><path d="m11 12 5-4.5 5 4.5-5 4.5z" fill="currentColor" /></Svg> },
];

export const ROUTINGS: { value: Routing; ar: string; en: string; icon: ReactNode }[] = [
  { value: 'curve', ar: 'منحنٍ', en: 'Curved', icon: <Spline aria-hidden="true" /> },
  { value: 'straight', ar: 'مستقيم', en: 'Straight', icon: <Slash aria-hidden="true" /> },
  { value: 'elbow', ar: 'بزوايا قائمة', en: 'With corners', icon: <CornerDownRight aria-hidden="true" /> },
];

/** Start is the right-hand side while the board is shown in Arabic. */
export const aligns = (board: Lang): { value: Align; ar: string; en: string; icon: ReactNode }[] => {
  const right = { icon: <AlignRight aria-hidden="true" />, ar: 'إلى اليمين', en: 'Right' };
  const left = { icon: <AlignLeft aria-hidden="true" />, ar: 'إلى اليسار', en: 'Left' };
  return [
    { value: 'start', ...(board === 'ar' ? right : left) },
    { value: 'center', ar: 'في الوسط', en: 'Centre', icon: <AlignCenter aria-hidden="true" /> },
    { value: 'end', ...(board === 'ar' ? left : right) },
  ];
};
