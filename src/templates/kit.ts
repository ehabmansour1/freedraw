import { generateNKeysBetween } from 'fractional-indexing';
import { mirrorEl } from '@/engine/mirror';
import { measureEl } from '@/engine/render';
import { hash } from '@/engine/sketch';
import { bi, DEFAULT_STYLE, LINE_KIND, MUTED } from '@/engine/theme';
import type {
  Bi, Binding, Box, El, FrameEl, LegendEl, LineEl, LineKind, NoteEl, Paper, PenEl, Scene, ShapeEl, TableEl, TextEl, TimelineEl,
} from '@/engine/types';

/**
 * A small language for writing templates. Positions are counted from the side
 * where reading starts, so a template is written once, left to right as in
 * English, and stored mirrored for its base language, Arabic.
 */

export type Words = [ar: string, en: string];

type Extra<T> = Partial<Omit<T, 'id' | 'type' | 'title' | 'body' | 'text' | 'label' | 'x' | 'y' | 'w' | 'h'>>;
const words = (w?: Words): Bi => (w ? bi(w[0], w[1]) : bi());

export interface Link extends Extra<Omit<LineEl, 'start' | 'end'>> {
  label?: Words;
  /** Attachment as a fraction of the box, counted from the start side; the middle by default. */
  from?: [fx: number, fy: number];
  to?: [fx: number, fy: number];
}

export class Board {
  private readonly els: El[] = [];
  private frame: string | null = null;

  constructor(
    private readonly id: string,
    private readonly title: Words,
    private readonly paper: Paper = 'dots',
  ) {}

  private base(box: Box) {
    const n = this.els.length + 1;
    return {
      ...DEFAULT_STYLE, ...box, id: `${this.id}-${n}`, angle: 0, seed: hash(`${this.id} ${n}`) % 2 ** 31, groups: [], frame: this.frame,
      locked: false, link: null, z: '', version: 1, nonce: 0, updated: 0, deleted: false,
    };
  }

  private add<T extends El>(el: T): T {
    this.els.push(el);
    return el;
  }

  /** Height the text of an element needs, whichever language is longer. */
  static need(el: El): number {
    return Math.max(measureEl(el, 'ar').h, measureEl(el, 'en').h);
  }

  shape(box: Box, title?: Words, body?: Words, o: Extra<ShapeEl> = {}): ShapeEl {
    return this.add({
      ...this.base(box), type: 'shape', kind: 'rect', title: words(title), body: words(body), font: 'hand', fontSize: 22, align: 'center',
      status: null, badge: null, ...o,
    });
  }

  note(box: Box, title?: Words, body?: Words, o: Extra<NoteEl> = {}): NoteEl {
    return this.add({
      ...this.base(box), type: 'note', title: words(title), body: words(body), tag: '', font: 'hand', fontSize: 21, align: 'start', status: null,
      fillStyle: 'solid', ...o,
    });
  }

  /** Free text. With a width it wraps, without one the box follows the text. */
  text(x: number, y: number, text: Words, o: Extra<TextEl> & { w?: number } = {}): TextEl {
    const { w, ...rest } = o;
    const el: TextEl = {
      ...this.base({ x, y, w: w ?? 0, h: 0 }), type: 'text', text: words(text), font: 'hand', fontSize: 22, align: 'start', autoWidth: !w, underline: false, ...rest,
    };
    if (!w) {
      el.w = Math.max(measureEl(el, 'ar').w, measureEl(el, 'en').w);
      if (el.align === 'center') el.x -= el.w / 2;
    }
    el.h = Board.need(el);
    return this.add(el);
  }

  /** Title of the board with a line under it that says what it is for. */
  heading(x: number, y: number, title: Words, about: Words) {
    this.text(x, y, title, { fontSize: 46 });
    this.text(x + 2, y + 72, about, { fontSize: 19, font: 'sans', stroke: MUTED });
  }

  /** A number in a circle, for steps and priorities. */
  number(x: number, y: number, n: number, fill: string, stroke: string) {
    this.shape({ x, y, w: 66, h: 66 }, [`${n}`, `${n}`], undefined, { kind: 'ellipse', fill, fillStyle: 'solid', stroke, fontSize: 20 });
  }

  /** Runs `fill` and puts everything it draws into the new frame. */
  lane(box: Box, title: Words, fill: () => void, o: Extra<FrameEl> = {}): FrameEl {
    const lane = this.add<FrameEl>({ ...this.base(box), type: 'frame', title: words(title), ...o });
    const outer = this.frame;
    this.frame = lane.id;
    fill();
    this.frame = outer;
    return lane;
  }

  /** Arrow between two elements. */
  link(from: El, to: El, kind: LineKind = 'flow', o: Link = {}): LineEl {
    const { from: a = [0.5, 0.5], to: b = [0.5, 0.5], label, ...rest } = o;
    const at = (el: El, [fx, fy]: [number, number]): [Binding, number, number] => [{ id: el.id, fx, fy }, el.x + el.w * fx, el.y + el.h * fy];
    const [start, x1, y1] = at(from, a);
    const [end, x2, y2] = at(to, b);
    const x = Math.min(x1, x2);
    const y = Math.min(y1, y2);
    const look = LINE_KIND[kind];
    return this.add({
      ...this.base({ x, y, w: Math.abs(x2 - x1), h: Math.abs(y2 - y1) }), type: 'line', pts: [x1 - x, y1 - y, x2 - x, y2 - y], kind, routing: 'curve', bend: 0,
      startHead: look.start, endHead: look.end, label: words(label), labelAt: 0.5, fontSize: 16, ...rest, start, end,
    });
  }

  /** Free line through points given as x, y pairs. */
  line(pts: number[], o: Extra<Omit<LineEl, 'pts'>> & { label?: Words } = {}): LineEl {
    const { label, ...rest } = o;
    const xs = pts.filter((_, i) => i % 2 === 0);
    const ys = pts.filter((_, i) => i % 2 === 1);
    const box = { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
    return this.add({
      ...this.base(box), type: 'line', pts: pts.map((v, i) => v - (i % 2 ? box.y : box.x)), kind: 'plain', routing: 'straight', bend: 0,
      startHead: 'none', endHead: 'none', start: null, end: null, label: words(label), labelAt: 0.5, fontSize: 16, ...rest,
    });
  }

  /** Handwriting. Points are x, y, pressure and are never mirrored: letters stay letters. */
  pen(x: number, y: number, pts: number[], o: Extra<Omit<PenEl, 'pts'>> = {}): PenEl {
    const xs = pts.filter((_, i) => i % 3 === 0);
    const ys = pts.filter((_, i) => i % 3 === 1);
    return this.add({ ...this.base({ x, y, w: Math.max(...xs), h: Math.max(...ys) }), type: 'pen', mode: 'pen', pts, ...o });
  }

  table(x: number, y: number, cols: number[], rows: Words[][], o: Extra<TableEl> & { rowH?: number } = {}): TableEl {
    const { rowH = 44, ...rest } = o;
    const el: TableEl = {
      ...this.base({ x, y, w: cols.reduce((a, b) => a + b, 0), h: 0 }), type: 'table', cells: rows.map((r) => r.map(words)), cols, rows: rows.map(() => rowH),
      header: true, font: 'hand', fontSize: 17, ...rest,
    };
    el.h = el.rows.reduce((a, b) => a + b, 0);
    return this.add(el);
  }

  timeline(box: Box, title: Words, items: [title: Words, body: Words, status: TimelineEl['items'][number]['status']][]): TimelineEl {
    return this.add({
      ...this.base(box), type: 'timeline', title: words(title),
      items: items.map(([t, b, status], i) => ({ id: `m${i + 1}`, title: words(t), body: words(b), status })),
    });
  }

  legend(box: Box): LegendEl {
    return this.add({ ...this.base(box), type: 'legend' });
  }

  scene(): Scene {
    const z = generateNKeysBetween(null, null, this.els.length);
    return {
      format: 'freedraw', v: 1, title: this.title[0], settings: { baseLang: 'ar', paper: this.paper, statusNames: {} },
      elements: this.els.map((el, i) => mirrorEl({ ...el, z: z[i] })), files: {},
    };
  }
}
