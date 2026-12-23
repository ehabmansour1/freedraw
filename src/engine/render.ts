import { resolveLine } from './connect';
import { elBox, growBox as grow, pointsBox, unionBox } from './geometry';
import { rng } from './sketch';
import { fontsVersion } from './text';
import { pick, STATUS, STATUS_KEYS } from './theme';
import type { Bi, Box, DocSettings, El, Lang, LineEl, Op, StatusKey, TableEl, Theme } from './types';
import { sameTarget, type TextBlock, type TextTarget } from './render/blocks';
import { badgeBlock, blocksOf, rowHeights as rowHeightsOf, textSize } from './render/layout';
import { drawLegend, drawTimeline, legendHeight, usedOn } from './render/board';
import { drawFrame, drawNote, drawShape, drawTable, drawText } from './render/boxes';
import { drawLine, lineLabel } from './render/lines';
import type { Painter } from './render/paint';
import { drawPen } from './render/pen';

/**
 * The one renderer. An element goes in, drawing primitives come out; canvas,
 * SVG, PDF and thumbnails all draw the same primitives.
 */

export type { TextBlock, TextTarget } from './render/blocks';

export interface RenderCtx {
  lang: Lang;
  theme: Theme;
  statusNames: DocSettings['statusNames'];
  resolve(id: string): El | undefined;
  /** Every element of the board, for the legend. */
  all(): El[];
  /** Text that is being edited: everything but this field is drawn. */
  hide?: (TextTarget & { id: string }) | null;
}

interface Entry {
  /** What the drawing depends on besides the element, language and theme. */
  deps: readonly unknown[];
  ops: Op[];
  /** Box around what is drawn, before rotation and without room for wobble. */
  box: Box;
}

let cache = new WeakMap<El, Partial<Record<string, Entry>>>();
let cachedFonts = -1;

type Names = Pick<RenderCtx, 'statusNames'>;
const nameOf = (ctx: Names, key: StatusKey): Bi => ctx.statusNames[key] ?? STATUS[key].name;
const namesOf = (ctx: Names) => Object.fromEntries(STATUS_KEYS.map((k) => [k, nameOf(ctx, k)])) as Record<StatusKey, Bi>;

const bound = (el: LineEl, ctx: RenderCtx) => [el.start && ctx.resolve(el.start.id), el.end && ctx.resolve(el.end.id)] as const;

function depsOf(el: El, ctx: RenderCtx): readonly unknown[] {
  if (el.type === 'line') return bound(el, ctx);
  if (el.type === 'shape') return el.badge ? [pick(nameOf(ctx, el.badge.status), ctx.lang)] : NONE;
  if (el.type !== 'legend') return NONE;
  const { statuses, kinds } = usedOn(ctx.all());
  return [...statuses.map((k) => pick(nameOf(ctx, k), ctx.lang)), ...statuses, ...kinds];
}
const NONE: readonly unknown[] = [];

const same = (a: readonly unknown[], b: readonly unknown[]) => a.length === b.length && a.every((v, i) => v === b[i]);

const painterOf = (el: El, ctx: RenderCtx): Painter => ({
  r: rng(el.seed),
  lang: ctx.lang,
  theme: ctx.theme,
  rough: el.roughness,
  hide: ctx.hide?.id === el.id ? ctx.hide : null,
});

function draw(el: El, ctx: RenderCtx): Omit<Entry, 'deps'> {
  const p = painterOf(el, ctx);
  const box: Box = { x: el.x, y: el.y, w: el.w, h: el.h };
  switch (el.type) {
    case 'shape':
      return { ops: drawShape(p, el, namesOf(ctx)), box };
    case 'note':
      return { ops: drawNote(p, el), box };
    case 'text': {
      const ops = drawText(p, el);
      // Text in the other language is rarely as wide as the stored box.
      const over = Math.max(0, blocksOf(el, ctx.lang)[0].layout.w - el.w);
      return { ops, box: { ...box, x: box.x - over, w: box.w + over * 2 } };
    }
    case 'pen':
      return { ops: drawPen(p, el), box };
    case 'line': {
      const { ops, geom } = drawLine(p, el, ctx.resolve);
      const label = lineLabel(el, geom, ctx.lang);
      const { layout } = label;
      const half = label.text ? { x: layout.w / 2 + 10, y: layout.h / 2 + 6 } : { x: 0, y: 0 };
      const reach = pointsBox([
        ...geom.points,
        { x: geom.label.x - half.x, y: geom.label.y - half.y },
        { x: geom.label.x + half.x, y: geom.label.y + half.y },
      ]);
      return { ops, box: reach };
    }
    case 'frame':
      return { ops: drawFrame(p, el), box };
    case 'image':
      return { ops: [{ t: 'image', fileId: el.fileId, x: el.x, y: el.y, w: el.w, h: el.h }], box };
    case 'legend':
      return { ops: drawLegend(p, el, usedOn(ctx.all()), namesOf(ctx)), box: { ...box, h: legendHeight(ctx.lang, el.w, usedOn(ctx.all()), namesOf(ctx)) } };
    case 'timeline':
      return { ops: drawTimeline(p, el), box };
    case 'table':
      return { ops: drawTable(p, el), box };
  }
}

function entryOf(el: El, ctx: RenderCtx): Entry {
  const deps = depsOf(el, ctx);
  if (ctx.hide?.id === el.id) return { deps, ...draw(el, ctx) };
  if (cachedFonts !== fontsVersion()) {
    cache = new WeakMap();
    cachedFonts = fontsVersion();
  }
  let byView = cache.get(el);
  if (!byView) cache.set(el, (byView = {}));
  const key = ctx.lang + ctx.theme;
  const hit = byView[key];
  if (hit && same(hit.deps, deps)) return hit;
  return (byView[key] = { deps, ...draw(el, ctx) });
}

/** Drawing primitives of an element, in world units and before its rotation. */
export const opsFor = (el: El, ctx: RenderCtx): Op[] => entryOf(el, ctx).ops;

/**
 * Box around everything the element paints, before rotation: arrowheads,
 * labels and badges included. Cheap unless the element is a line or text.
 */
export function paintedBox(el: El, ctx: RenderCtx): Box {
  const box = OWN_BOX.has(el.type) ? entryOf(el, ctx).box : el;
  return grow(box, 18 + el.strokeWidth * 4);
}
/** Elements whose drawing may be larger than their stored box. */
const OWN_BOX = new Set<El['type']>(['line', 'text', 'legend']);

/** Bounds of everything the given elements paint, for exports, thumbnails and zooming to fit. */
export function sceneBox(els: El[], ctx: RenderCtx): Box | null {
  if (!els.length) return null;
  const [first, ...rest] = els.map((el) => {
    if (!OWN_BOX.has(el.type)) return elBox(el);
    const { x, y, w, h } = entryOf(el, ctx).box;
    return el.type === 'line' ? { x, y, w, h } : elBox({ ...el, x, y, w, h } as El);
  });
  return unionBox(first, ...rest);
}

/** Rotation used for drawing: the element's own angle, plus the small tilt of a note. */
export function drawAngle(el: El, lang: Lang): number {
  if (el.type !== 'note' || !el.roughness) return el.angle;
  // Taken from the seed but not from the strokes, so the paper does not jump when a style changes.
  const tilt = (rng(el.seed ^ 0x5bd1e995)() * 2 - 1) * 0.021;
  return el.angle + (lang === 'ar' ? -tilt : tilt);
}

/**
 * Smallest size that fits the element's text. `h` is what the text needs at
 * the element's current width (or at `w`, when that is larger). Elements
 * without text of their own report their present size.
 */
export function measureEl(el: El, lang: Lang, ctx?: RenderCtx): { w: number; h: number } {
  if (el.type === 'legend' && ctx) return { w: 160, h: legendHeight(lang, el.w, usedOn(ctx.all()), namesOf(ctx)) };
  return textSize(el, lang) ?? { w: el.w, h: el.h };
}

/** Height each table row needs for its text, never less than the row has now. */
export const rowHeights = (el: TableEl, lang: Lang): number[] => rowHeightsOf(el, lang).map((h, i) => Math.max(h, el.rows[i]));

/**
 * Where and how one text field is drawn, for laying an input exactly over it.
 * The field may still be empty. Rotate the input by drawAngle() around the
 * element's centre.
 */
export function textBlock(el: El, target: TextTarget, ctx: Pick<RenderCtx, 'lang' | 'resolve' | 'statusNames'>): TextBlock | null {
  if (target.field === 'badge') return el.type === 'shape' && el.badge ? badgeBlock(el, el.badge, namesOf(ctx), ctx.lang).block : null;
  if (el.type === 'line') return target.field === 'label' ? lineLabel(el, resolveLine(el, ctx.resolve), ctx.lang) : null;
  return blocksOf(el, ctx.lang, target).find((b) => sameTarget(b, target)) ?? null;
}
