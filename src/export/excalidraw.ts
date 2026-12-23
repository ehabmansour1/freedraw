import { bindingAt } from '@/engine/connect';
import { streamline } from '@/engine/simplify';
import { INK } from '@/engine/theme';
import type { Align, Bi, Binding, Box, El, FillStyle, FontKey, Head, Lang, PenEl, Scene, ShapeKind } from '@/engine/types';
import { parseColor, parseScene } from './validate';

/**
 * Excalidraw files. Their elements are turned into loose copies of ours, which
 * then pass the same check as every other board from outside, so nothing here
 * has to be strict.
 */

type Raw = Record<string, unknown>;
const isRaw = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown, fallback = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const str = (v: unknown) => (typeof v === 'string' ? v : '');

const ARABIC = /[\u0620-\u064A\u066E-\u06D3]/;
const langOf = (s: string): Lang => (ARABIC.test(s) ? 'ar' : 'en');
const words = (s: string): Bi => ({ ar: '', en: '', [langOf(s)]: s });

const SHAPES: Record<string, ShapeKind> = { rectangle: 'rect', ellipse: 'ellipse', diamond: 'diamond', embeddable: 'rect', iframe: 'rect' };
const FILL_STYLES: Record<string, FillStyle> = { hachure: 'hachure', 'cross-hatch': 'cross', zigzag: 'hachure', solid: 'solid', dots: 'dots' };
const HEADS: Record<string, Head> = {
  arrow: 'arrow', triangle: 'triangle', triangle_outline: 'triangle', dot: 'dot', circle: 'dot', circle_outline: 'dot', diamond: 'diamond', diamond_outline: 'diamond',
};
/** By their numbers: 1 and 5 are handwriting, 3 and 8 are for code, the rest are plain. */
const fontOf = (family: unknown): FontKey => (family === 1 || family === 5 ? 'hand' : family === 3 || family === 8 ? 'mono' : 'sans');

/** Their left and right are fixed sides; ours follow the direction of the text. */
function alignOf(side: unknown, lang: Lang): Align {
  if (side === 'center') return 'center';
  return (side === 'right') === (lang === 'ar') ? 'start' : 'end';
}

/** Their pen draws a stroke 4.25 times its nominal width, ours 1.25 times. */
const PEN = 4.25 / 1.25;

function common(e: Raw): Raw {
  const back = parseColor(e.backgroundColor, '');
  return {
    id: e.id, x: num(e.x), y: num(e.y), w: num(e.width), h: num(e.height), angle: num(e.angle), stroke: parseColor(e.strokeColor, INK),
    ...(back ? { fill: back, fillStyle: FILL_STYLES[str(e.fillStyle)] ?? 'hachure' } : { fillStyle: 'none' }),
    strokeWidth: num(e.strokeWidth, 1.8), strokeStyle: e.strokeStyle, roughness: num(e.roughness, 1), opacity: num(e.opacity, 100), seed: e.seed,
    groups: e.groupIds, frame: e.frameId, locked: e.locked, link: e.link,
  };
}

interface Label {
  text: string;
  size: number;
  font: FontKey;
}

function labelOf(e: Raw | undefined): Label | null {
  // originalText is what was typed, text has the line breaks of their layout in it.
  const text = e ? str(e.originalText) || str(e.text) : '';
  return e && text ? { text, size: num(e.fontSize, 20), font: fontOf(e.fontFamily) } : null;
}

function binding(v: unknown, tip: { x: number; y: number }, boxes: Map<string, El>): Binding | null {
  const target = isRaw(v) ? boxes.get(str(v.elementId)) : undefined;
  if (!target || !isRaw(v)) return null;
  const fixed = Array.isArray(v.fixedPoint) ? v.fixedPoint : null;
  return fixed ? { id: target.id, fx: num(fixed[0], 0.5), fy: num(fixed[1], 0.5) } : bindingAt(target, tip);
}

function line(e: Raw, b: Raw, label: Label | null, boxes: Map<string, El>): Raw {
  const pts = (Array.isArray(e.points) ? e.points : []).filter(Array.isArray).map((p) => ({ x: num(p[0]), y: num(p[1]) }));
  const at = (p: { x: number; y: number }) => ({ x: num(e.x) + p.x, y: num(e.y) + p.y });
  const start = pts.length > 1 ? binding(e.startBinding, at(pts[0]), boxes) : null;
  const end = pts.length > 1 ? binding(e.endBinding, at(pts[pts.length - 1]), boxes) : null;
  const elbow = e.elbowed === true;
  // An elbow finds its own way; their corners would only fight with it.
  const kept = elbow && start && end ? [pts[0], pts[pts.length - 1]] : pts;
  return {
    ...b, type: 'line', angle: 0, pts: kept.flatMap((p) => [p.x, p.y]), kind: 'plain', routing: elbow ? 'elbow' : e.roundness || e.strokeSharpness === 'round' ? 'curve' : 'straight',
    bend: 0, startHead: HEADS[str(e.startArrowhead)] ?? 'none', endHead: HEADS[str(e.endArrowhead)] ?? 'none', start, end,
    label: words(label?.text ?? ''), labelAt: 0.5, fontSize: label ? Math.min(label.size, 40) : 16,
  };
}

function pen(e: Raw, b: Raw): Raw {
  const pressures = Array.isArray(e.pressures) && e.simulatePressure !== true ? e.pressures : [];
  const flat = (Array.isArray(e.points) ? e.points : []).filter(Array.isArray).flatMap((p, i) => [num(p[0]), num(p[1]), num(pressures[i], 0.5) || 0.5]);
  const strokeWidth = num(e.strokeWidth, 1) * PEN;
  const pts: PenEl['pts'] = flat.length > 6_000 ? streamline(flat, 1, strokeWidth) : flat;
  return { ...b, type: 'pen', mode: 'pen', pts, strokeWidth };
}

function text(e: Raw, b: Raw): Raw {
  const label = labelOf(e);
  const lang = langOf(label?.text ?? '');
  return {
    ...b, type: 'text', text: words(label?.text ?? ''), font: label?.font, fontSize: label?.size, align: alignOf(e.textAlign, lang), autoWidth: e.autoResize !== false,
    underline: false, fillStyle: 'none',
  };
}

const isBoxed = (el: Raw): el is Raw & Box => el.type === 'shape' || el.type === 'image' || el.type === 'text' || el.type === 'frame';

export const isExcalidraw = (v: unknown): v is Raw & { elements: unknown[] } =>
  isRaw(v) && (v.type === 'excalidraw' || v.type === 'excalidraw/clipboard') && Array.isArray(v.elements);

/** `files` are their pictures, already converted, by their id. */
export function fromExcalidraw(data: Raw & { elements: unknown[] }, files: Scene['files']): Scene | null {
  const all = data.elements.filter(isRaw).filter((e) => e.isDeleted !== true);
  const byId = new Map(all.map((e) => [str(e.id), e]));
  const inside = new Map(all.flatMap((e) => (e.type === 'text' && byId.has(str(e.containerId)) ? [[str(e.containerId), e]] : [])));
  const boxes = new Map<string, El>();
  const lines: { at: number; e: Raw; b: Raw }[] = [];
  const out: (Raw | null)[] = all.map((e, i) => {
    const b = common(e);
    const label = labelOf(inside.get(str(e.id)));
    const kind = str(e.type);
    if (kind === 'arrow' || kind === 'line') {
      lines.push({ at: i, e, b });
      return null;
    }
    if (kind === 'text' && byId.has(str(e.containerId))) return null;
    let el: Raw | null = null;
    if (SHAPES[kind]) {
      const round = kind === 'rectangle' && (e.roundness || e.strokeSharpness === 'round');
      el = {
        ...b, type: 'shape', kind: round ? 'round' : SHAPES[kind], title: words(label?.text ?? ''), font: label?.font ?? 'hand', fontSize: label?.size ?? 20, align: 'center',
      };
    } else if (kind === 'freedraw') el = pen(e, b);
    else if (kind === 'text') el = text(e, b);
    else if (kind === 'image') el = { ...b, type: 'image', fileId: files[str(e.fileId)]?.id, fillStyle: 'none' };
    else if (kind === 'frame' || kind === 'magicframe') el = { ...b, type: 'frame', title: words(str(e.name)), fillStyle: 'none' };
    if (el && isBoxed(el)) boxes.set(str(e.id), el as unknown as El);
    return el;
  });
  // Lines come last because they need the shapes they hold on to.
  for (const { at, e, b } of lines) out[at] = line(e, b, labelOf(inside.get(str(e.id))), boxes);
  const texts = all.map((e) => str(e.text)).join('');
  return parseScene({
    format: 'freedraw', v: 1, title: '', elements: out.filter((e) => e !== null),
    settings: { baseLang: !texts || langOf(texts) === 'ar' ? 'ar' : 'en', paper: isRaw(data.appState) && data.appState.gridModeEnabled ? 'grid' : 'dots', statusNames: {} },
    files: Object.fromEntries(Object.values(files).map((f) => [f.id, f])),
  });
}
