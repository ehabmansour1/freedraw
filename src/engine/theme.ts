import type { Bi, Head, Lang, LineKind, StatusKey, Style, Theme } from './types';

/** Colours of the original process map (Open Color pastels on white paper). */
export const INK = '#1e1e1e';
export const PAPER = '#ffffff';
export const DOT = '#e9ecef';
export const MUTED = '#495057';
export const FAINT = '#868e96';

export const STATUS: Record<StatusKey, { fill: string; stroke: string; name: Bi }> = {
  done: { fill: '#b2f2bb', stroke: '#2f9e44', name: { ar: 'مُنجَز', en: 'Done' } },
  ready: { fill: '#a5d8ff', stroke: '#1971c2', name: { ar: 'جاهز', en: 'Ready' } },
  progress: { fill: '#ffec99', stroke: '#f08c00', name: { ar: 'قيد العمل', en: 'In progress' } },
  blocked: { fill: '#ffc9c9', stroke: '#e03131', name: { ar: 'بانتظار ردّ', en: 'Waiting' } },
  rule: { fill: '#dee2e6', stroke: '#495057', name: { ar: 'قاعدة عمل', en: 'Working rule' } },
  plain: { fill: '#ffffff', stroke: '#1e1e1e', name: { ar: 'عادي', en: 'Plain' } },
};
export const STATUS_KEYS = Object.keys(STATUS) as StatusKey[];

export const LINE_KIND: Record<
  LineKind,
  { stroke: string; label: string; dash: number[] | null; start: Head; end: Head; name: Bi }
> = {
  flow: { stroke: '#1e1e1e', label: '#1e1e1e', dash: null, start: 'none', end: 'arrow', name: { ar: 'التسلسل', en: 'Flow' } },
  return: { stroke: '#e03131', label: '#c92a2a', dash: [9, 8], start: 'none', end: 'arrow', name: { ar: 'إرجاع مع ملاحظات', en: 'Return with notes' } },
  resubmit: { stroke: '#2f9e44', label: '#2b8a3e', dash: [9, 8], start: 'none', end: 'arrow', name: { ar: 'إعادة إرسال', en: 'Resubmit' } },
  sync: { stroke: '#1971c2', label: '#1864ab', dash: [5, 6], start: 'arrow', end: 'arrow', name: { ar: 'تزامن', en: 'Kept in sync' } },
  plain: { stroke: '#1e1e1e', label: '#1e1e1e', dash: null, start: 'none', end: 'none', name: { ar: 'خط', en: 'Line' } },
};
export const LINE_KINDS = Object.keys(LINE_KIND) as LineKind[];

export const STROKES = ['#1e1e1e', '#e03131', '#f08c00', '#2f9e44', '#1971c2', '#6741d9', '#c2255c', '#868e96'];
export const FILLS = ['#ffffff', '#ffc9c9', '#ffec99', '#b2f2bb', '#a5d8ff', '#d0bfff', '#fcc2d7', '#dee2e6'];

export const DEFAULT_STYLE: Style = {
  stroke: INK,
  fill: '#a5d8ff',
  fillStyle: 'none',
  strokeWidth: 1.8,
  strokeStyle: 'solid',
  roughness: 1,
  opacity: 100,
};

/** Effective text of a bilingual field, falling back to the other language. */
export const pick = (b: Bi, lang: Lang): string => b[lang] || b[lang === 'ar' ? 'en' : 'ar'];
export const bi = (ar = '', en = ''): Bi => ({ ar, en });

/* ---------------------------------------------------------------- dark mode */

function toHsl(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}

const cache = new Map<string, string>();

/**
 * Colours are stored as light-paper colours. On dark paper lightness is
 * flipped and squeezed, so ink turns chalk-white and pastels turn deep.
 */
export function themed(color: string, theme: Theme, role: 'ink' | 'fill' = 'ink'): string {
  if (theme === 'light' || !/^#[0-9a-f]{6}$/i.test(color)) return color;
  const key = theme + role + color;
  const hit = cache.get(key);
  if (hit) return hit;
  const [h, s, l] = toHsl(color);
  // White paper boxes become the paper itself, pastels become deep tints of it.
  if (role === 'fill' && l > 0.985) return paperColor(theme);
  const nl = role === 'fill' ? 0.13 + (1 - l) * 0.62 : 0.93 - l * 0.42;
  const ns = role === 'fill' ? s * 0.42 : Math.min(1, s * 0.92);
  const out = `hsl(${Math.round(h)} ${Math.round(ns * 100)}% ${Math.round(nl * 100)}%)`;
  cache.set(key, out);
  return out;
}

const SHEET: Record<Theme, [paper: string, dot: string]> = {
  light: [PAPER, DOT],
  dark: ['#1b1c1f', '#33353a'],
  chalk: ['#1f3d33', '#31574a'],
};
export const paperColor = (theme: Theme) => SHEET[theme][0];
export const dotColor = (theme: Theme) => SHEET[theme][1];
