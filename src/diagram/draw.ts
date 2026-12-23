import { generateNKeysBetween } from 'fractional-indexing';
import { mirrorEl } from '@/engine/mirror';
import { measureEl } from '@/engine/render';
import { hash } from '@/engine/sketch';
import { layoutText } from '@/engine/text';
import { bi, DEFAULT_STYLE, LINE_KIND, pick } from '@/engine/theme';
import type { Bi, Binding, Box, El, FrameEl, Lang, LineEl, LineKind, Pt, Scene, ShapeEl, TextEl } from '@/engine/types';
import type { Diagram, DiagramNode } from './types';

/** Collects the elements of a diagram, drawn from left to right as in English. */

const LABEL_SIZE = 16;
/** Labels wrap at the width the renderer gives them. */
const LABEL_WIDTH = 250;
const TITLE = 38;

type Extra<T> = Partial<Omit<T, 'id' | 'type'>>;

export const needs = (el: El) => Math.max(measureEl(el, 'ar').h, measureEl(el, 'en').h);

/** Room a label takes, whichever language is longer. */
export function labelSize(label: Bi): { w: number; h: number } {
  if (!label.ar && !label.en) return { w: 0, h: 0 };
  const sizes = (['ar', 'en'] as const).map((lang) => layoutText(pick(label, lang), { font: 'hand', size: LABEL_SIZE, lang, role: 'body', maxWidth: LABEL_WIDTH }));
  return { w: Math.max(...sizes.map((s) => s.w)), h: Math.max(...sizes.map((s) => s.h)) };
}

export interface LineOptions extends Extra<Omit<LineEl, 'pts' | 'start' | 'end'>> {
  /** Points between the two ends. */
  via?: Pt[];
}

export class Sheet {
  private readonly els: El[] = [];

  base(box: Box, frame: string | null = null) {
    const n = this.els.length + 1;
    return {
      ...DEFAULT_STYLE, ...box, id: `diagram-${n}`, angle: 0, seed: hash(`diagram ${n}`) % 2 ** 31, groups: [], frame, locked: false, link: null, z: '',
      version: 1, nonce: 0, updated: 0, deleted: false,
    };
  }

  add<T extends El>(el: T): T {
    this.els.push(el);
    return el;
  }

  frame(box: Box, title: Bi): FrameEl {
    return this.add({ ...this.base(box), type: 'frame', title });
  }

  /** The box of a step, not on the sheet yet, so that it can be measured first. */
  step(node: DiagramNode, o: Extra<ShapeEl> = {}): ShapeEl {
    return {
      ...this.base({ x: 0, y: 0, w: 0, h: 0 }), type: 'shape', kind: node.shape, title: node.title, body: bi(), font: 'hand', fontSize: 22, align: 'center',
      status: node.status, badge: null, ...o,
    };
  }

  /** Puts a measured step on the sheet. */
  put(el: ShapeEl): ShapeEl {
    const { id, seed } = this.base(el);
    return this.add({ ...el, id, seed });
  }

  line(from: El, to: El, start: [fx: number, fy: number], end: [fx: number, fy: number], kind: LineKind, label: Bi, o: LineOptions = {}): LineEl {
    const { via = [], ...rest } = o;
    const bind = (el: El, [fx, fy]: [number, number]): Binding => ({ id: el.id, fx, fy });
    const at = (el: El, [fx, fy]: [number, number]): Pt => ({ x: el.x + el.w * fx, y: el.y + el.h * fy });
    const pts = [at(from, start), ...via, at(to, end)];
    const x = Math.min(...pts.map((p) => p.x));
    const y = Math.min(...pts.map((p) => p.y));
    const box = { x, y, w: Math.max(...pts.map((p) => p.x)) - x, h: Math.max(...pts.map((p) => p.y)) - y };
    return this.add({
      ...this.base(box, from.frame === to.frame ? from.frame : null), type: 'line', pts: pts.flatMap((p) => [p.x - x, p.y - y]), kind, routing: 'curve', bend: 0,
      startHead: LINE_KIND[kind].start, endHead: LINE_KIND[kind].end, label, labelAt: 0.5, fontSize: LABEL_SIZE, ...rest,
      start: bind(from, start), end: bind(to, end),
    });
  }

  /** The finished scene: the title above the drawing, everything turned to the reading direction. */
  scene(diagram: Diagram, lang: Lang): Scene {
    const { title } = diagram;
    if (title && this.els.length) {
      const x = Math.min(...this.els.map((e) => e.x));
      const y = Math.min(...this.els.map((e) => e.y));
      const el: TextEl = { ...this.base({ x, y: 0, w: 0, h: 0 }), type: 'text', text: title, font: 'hand', fontSize: TITLE, align: 'start', autoWidth: true, underline: false };
      el.w = Math.max(measureEl(el, 'ar').w, measureEl(el, 'en').w);
      el.h = needs(el);
      this.add({ ...el, y: y - el.h - 26 });
    }
    const z = generateNKeysBetween(null, null, this.els.length);
    const ordered = this.els.map((el, i) => ({ ...el, z: z[i] }));
    return {
      format: 'freedraw', v: 1, title: title ? pick(title, lang) : '', settings: { baseLang: lang, paper: 'dots', statusNames: {} },
      elements: lang === 'ar' ? ordered.map(mirrorEl) : ordered, files: {},
    };
  }
}
