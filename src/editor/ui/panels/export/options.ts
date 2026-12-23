import { frames } from '@/editor/actions';
import { toScene, type Editor } from '@/editor/store';
import { mirrored } from '@/engine/mirror';
import type { Bi, El, Lang, Scene, Theme } from '@/engine/types';
import { subset } from '@/export/view';
import { lineOf } from '../shared/texts';

export type Format = 'png' | 'svg' | 'pdf' | 'html' | 'video' | 'file';
/** What goes into the file. `pages`: one page for every frame. */
export type Scope = 'board' | 'selection' | 'frame' | 'pages';
export type Tongue = Lang | 'both';
export type Scale = '1' | '2' | '3' | '4';

export interface Choices {
  format: Format;
  scope: Scope;
  /** Id of the frame for scope 'frame'. */
  frame: string;
  tongue: Tongue;
  theme: Theme;
  paper: boolean;
  scale: Scale;
}

export const FORMATS: { value: Format; name: Bi; about: Bi }[] = [
  { value: 'png', name: { ar: 'صورة PNG', en: 'PNG picture' }, about: { ar: 'للعروض والمحادثات والمستندات', en: 'For slides, chats and documents' } },
  { value: 'svg', name: { ar: 'رسم SVG', en: 'SVG drawing' }, about: { ar: 'يبقى واضحًا بأي حجم، ويُفتح في برامج التصميم', en: 'Stays sharp at any size and opens in design tools' } },
  { value: 'pdf', name: { ar: 'ملف PDF', en: 'PDF file' }, about: { ar: 'للطباعة والإرسال، وتبقى روابطه قابلة للنقر', en: 'For printing and sending. Its links stay clickable' } },
  { value: 'html', name: { ar: 'صفحة تفاعلية', en: 'Interactive page' }, about: { ar: 'تُفتح في أي متصفح بلا إنترنت، باللغتين، مع التحريك والتكبير', en: 'Opens in any browser without internet, in both languages, with panning and zoom' } },
  { value: 'video', name: { ar: 'فيديو', en: 'Video' }, about: { ar: 'اللوحة وهي تُرسم، حتى 30 ثانية', en: 'The board being drawn, up to 30 seconds' } },
  { value: 'file', name: { ar: 'ملف freedraw', en: 'freedraw file' }, about: { ar: 'نسخة كاملة تفتحها هنا وتكمل الرسم عليها', en: 'A full copy that you can open here and go on drawing' } },
];

/** Which questions a format raises. */
export const ASKS: Record<Format, { look: boolean; both: boolean; paper: boolean; scale: boolean; pages: boolean }> = {
  png: { look: true, both: true, paper: true, scale: true, pages: false },
  svg: { look: true, both: true, paper: true, scale: false, pages: false },
  pdf: { look: true, both: true, paper: false, scale: false, pages: true },
  html: { look: true, both: false, paper: false, scale: false, pages: false },
  video: { look: true, both: false, paper: false, scale: false, pages: false },
  file: { look: false, both: false, paper: false, scale: false, pages: false },
};

/** Choices that a format cannot take fall back to the nearest one it can. */
export function settle(c: Choices): Choices {
  const asks = ASKS[c.format];
  return {
    ...c,
    scope: c.scope === 'pages' && !asks.pages ? 'board' : c.scope,
    tongue: c.tongue === 'both' && !asks.both ? 'ar' : c.tongue,
  };
}

export const languagesOf = (tongue: Tongue): Lang[] => (tongue === 'both' ? ['ar', 'en'] : [tongue]);

/** Elements that go into the file; undefined means all of them. */
export function idsOf(editor: Editor, c: Choices): string[] | undefined {
  if (c.scope === 'selection') return editor.getState().selection;
  if (c.scope === 'frame') return [c.frame];
  return undefined;
}

/** Frames with a name to choose from; those without one are numbered. */
export const frameNames = (editor: Editor, lang: Lang, unnamed: (n: number) => string) =>
  frames(editor).map((f, i) => ({ id: f.id, name: lineOf(f.title, lang) || unnamed(i + 1) }));

/** The board exactly as the file will contain it. */
export const partOf = (editor: Editor, c: Choices): Scene => subset(toScene(editor.getState()), idsOf(editor, c));

export const seenIn = (scene: Scene, lang: Lang): El[] => (scene.settings.baseLang === lang ? scene.elements : scene.elements.map(mirrored));
