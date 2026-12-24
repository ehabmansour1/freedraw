import { ImageCache } from '@/engine/canvas';
import { bakeLine } from '@/engine/connect';
import { growBox } from '@/engine/geometry';
import { mirrored } from '@/engine/mirror';
import { sceneBox, type RenderCtx } from '@/engine/render';
import { studio } from '@/engine/studio';
import { pick } from '@/engine/theme';
import type { Bi, Box, El, Lang, Paper, Scene } from '@/engine/types';
import type { ExportOptions } from './options';

/** What an export draws: visible elements in the space of the chosen language. */
export interface View {
  lang: Lang;
  /** Bottom to top. */
  els: El[];
  ctx: RenderCtx;
  /** Part of the board to show, with some paper around it. */
  box: Box;
  paper: Paper | null;
}

const PADDING = 32;
const EMPTY: Box = { x: 0, y: 0, w: 400, h: 300 };

const byZ = (a: El, b: El) => (a.z < b.z ? -1 : a.z > b.z ? 1 : a.id < b.id ? -1 : 1);

/**
 * The board an export really contains: no deleted elements, only the chosen
 * ones, only the pictures they use. Lines that lose the shape they were bound
 * to stay exactly where they were drawn.
 */
export function subset(scene: Scene, ids?: Iterable<string>): Scene {
  let elements = scene.elements.filter((e) => !e.deleted).sort(byZ);
  if (ids) {
    const all = new Map(elements.map((e) => [e.id, e]));
    const chosen = new Set(ids);
    /** A frame brings everything in it, also through frames inside it. */
    const included = (el: El): boolean => {
      const seen = new Set<string>();
      for (let e: El | undefined = el; e && !seen.has(e.id); e = e.frame ? all.get(e.frame) : undefined) {
        if (chosen.has(e.id)) return true;
        seen.add(e.id);
      }
      return false;
    };
    const kept = new Set(elements.filter(included).map((e) => e.id));
    const gone = (id: string) => !kept.has(id);
    elements = elements.filter((e) => kept.has(e.id)).map((e) => {
      const frame = e.frame && gone(e.frame) ? null : e.frame;
      if (e.type !== 'line') return { ...e, frame };
      const start = e.start && gone(e.start.id) ? null : e.start;
      const end = e.end && gone(e.end.id) ? null : e.end;
      if (start === e.start && end === e.end) return { ...e, frame };
      return { ...bakeLine(e, (id) => all.get(id), gone), frame, start, end };
    });
  }
  const used = new Set(elements.flatMap((e) => (e.type === 'image' ? [e.fileId] : [])));
  return { ...scene, elements, files: Object.fromEntries(Object.entries(scene.files).filter(([id]) => used.has(id))) };
}

/** Prepares a board, already cut down by subset(), for drawing in one language. */
export function viewOf(scene: Scene, o: Omit<ExportOptions, 'ids'>): View {
  const { lang, theme } = o;
  const els = lang === scene.settings.baseLang ? scene.elements : scene.elements.map(mirrored);
  const byId = new Map(els.map((e) => [e.id, e]));
  const ctx: RenderCtx = { lang, theme, statusNames: scene.settings.statusNames, resolve: (id) => byId.get(id), all: () => els };
  const box = o.box ?? growBox(sceneBox(els, ctx) ?? EMPTY, PADDING);
  return { lang, els, ctx, box, paper: o.paper === undefined ? scene.settings.paper : o.paper };
}

/** Decoded pictures of a board, ready to be drawn. */
export async function loadImages(scene: Scene): Promise<ImageCache> {
  const ids = Object.keys(scene.files);
  const { pixels } = studio();
  const images = new ImageCache((id) => scene.files[id], undefined, pixels && pixels / ids.length);
  await images.ready(ids);
  return images;
}

/** The same part of the board in the other language. */
export const mirrorBox = (b: Box): Box => ({ ...b, x: -(b.x + b.w) });

/**
 * The title in the other language. A board has one title, but its heading
 * usually says the same thing in both.
 */
export function titleIn(scene: Scene, lang: Lang): string {
  const title = scene.title.trim();
  const same = (b: Bi) => !!title && (b.ar.trim() === title || b.en.trim() === title);
  for (const el of scene.elements) {
    const text = el.type === 'text' ? el.text : 'title' in el ? el.title : null;
    if (text && same(text)) return pick(text, lang).trim();
  }
  return title || (lang === 'ar' ? 'لوحة بلا عنوان' : 'Untitled board');
}
