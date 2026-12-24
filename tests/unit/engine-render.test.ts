import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { paintScene } from '@/engine/canvas';
import { drawAngle, measureEl, opsFor, paintedBox, rowHeights, sceneBox, textBlock, type RenderCtx } from '@/engine/render';
import { hachure, polygon, rng, segment } from '@/engine/sketch';
import { opsToSvg, sceneToSvg } from '@/engine/svg';
import { fontStack, fontsVersion, isolate, layoutText, normalizeSearch, setMeasurer, textDir } from '@/engine/text';
import { bi, DEFAULT_STYLE, INK, paperColor, STATUS } from '@/engine/theme';
import type {
  El, FillStyle, Lang, LegendEl, LineEl, NoteEl, Op, PenEl, Scene, ShapeEl, ShapeKind, TableEl, TextEl, TimelineEl,
} from '@/engine/types';

/** Every letter is half its font size wide, so expected sizes can be worked out by hand. */
const marks = /[\u064B-\u065F\u2066-\u2069]/g;
const sizeOf = (font: string) => parseFloat(/([\d.]+)px/.exec(font)![1]);
beforeAll(() =>
  setMeasurer({
    width: (s, font) => (s.replace(marks, '').length * sizeOf(font)) / 2,
    metrics: (font) => ({ ascent: sizeOf(font), descent: sizeOf(font) * 0.3 }),
  }),
);
afterAll(() => setMeasurer(null));

let n = 0;
beforeEach(() => (n = 0));
const base = (x = 0, y = 0, w = 300, h = 120) => ({
  ...DEFAULT_STYLE, id: `e${++n}`, x, y, w, h, angle: 0, seed: 7 + n, groups: [], frame: null, locked: false, link: null, z: `a${n}`,
  version: 1, nonce: 1, updated: 0, deleted: false,
});
const shape = (o: Partial<ShapeEl> = {}): ShapeEl => ({
  ...base(), type: 'shape', kind: 'rect', title: bi('عنوان', 'Title'), body: bi('تفصيل', 'Detail'), font: 'hand', fontSize: 20, align: 'center', status: null, badge: null, ...o,
});
const note = (o: Partial<NoteEl> = {}): NoteEl => ({
  ...base(), type: 'note', title: bi('عنوان', 'Title'), body: bi('تفصيل', 'Detail'), tag: 'v1', font: 'hand', fontSize: 20, align: 'start', status: null, fillStyle: 'solid', ...o,
});
const text = (o: Partial<TextEl> = {}): TextEl => ({
  ...base(), type: 'text', text: bi('نص', 'text'), font: 'sans', fontSize: 20, align: 'start', autoWidth: true, underline: false, ...o,
});
const line = (o: Partial<LineEl> = {}): LineEl => ({
  ...base(), type: 'line', pts: [0, 0, 200, 0], kind: 'flow', routing: 'curve', bend: 0, startHead: 'none', endHead: 'arrow', start: null, end: null, label: bi(), labelAt: 0.5, fontSize: 16, ...o,
});
const pen = (o: Partial<PenEl> = {}): PenEl => ({ ...base(), type: 'pen', mode: 'pen', pts: [0, 0, 0.5, 40, 30, 0.7, 90, 10, 0.4, 120, 60, 0.6], ...o });
const table = (o: Partial<TableEl> = {}): TableEl => ({
  ...base(0, 0, 300, 80), type: 'table', cells: [[bi('أ', 'A'), bi('ب', 'B')], [bi('ج', 'C'), bi('د', 'D')]], cols: [100, 200], rows: [40, 40], header: true, font: 'sans', fontSize: 16, ...o,
});
const legend = (): LegendEl => ({ ...base(0, 0, 900, 80), type: 'legend' });
const timeline = (): TimelineEl => ({
  ...base(0, 0, 900, 260), type: 'timeline', title: bi('الخطة', 'Plan'),
  items: [
    { id: 'm1', title: bi('الآن', 'Now'), body: bi('بداية', 'start'), status: 'done' },
    { id: 'm2', title: bi('لاحقًا', 'Later'), body: bi('نهاية', 'end'), status: 'ready' },
  ],
});

const ctxOf = (els: El[], lang: Lang = 'ar', o: Partial<RenderCtx> = {}): RenderCtx => ({
  lang, theme: 'light', statusNames: {}, resolve: (id) => els.find((e) => e.id === id), all: () => els, ...o,
});
const draw = (el: El, lang: Lang = 'ar', o: Partial<RenderCtx> = {}) => opsFor(el, ctxOf([el], lang, o));
type PathOp = Extract<Op, { t: 'path' }>;
type TextOp = Extract<Op, { t: 'text' }>;
const paths = (ops: Op[]) => ops.filter((o): o is PathOp => o.t === 'path');
const texts = (ops: Op[]) => ops.filter((o): o is TextOp => o.t === 'text');
const bare = (s: string) => s.replace(/[\u2066-\u2069]/g, '');

const KINDS: ShapeKind[] = ['rect', 'round', 'ellipse', 'diamond', 'triangle', 'parallelogram', 'hexagon', 'cylinder', 'document', 'cloud', 'star', 'heart', 'speech'];

describe('sketch', () => {
  it('repeats itself for the same seed only', () => {
    const run = (seed: number) => polygon(rng(seed), [{ x: 0, y: 0 }, { x: 90, y: 0 }, { x: 90, y: 60 }]);
    expect(run(1)).toBe(run(1));
    expect(run(1)).not.toBe(run(2));
  });

  it('draws a ruler-straight line at zero roughness and a bowed one otherwise', () => {
    expect(segment(rng(1), { x: 0, y: 0 }, { x: 100, y: 0 }, 0)).toBe('M0 0 L100 0');
    expect(segment(rng(1), { x: 0, y: 0 }, { x: 100, y: 0 })).toMatch(/^M\S+ \S+ Q/);
  });

  it('stays near the ends it was given, however short the line', () => {
    for (let seed = 0; seed < 40; seed++) {
      const nums = segment(rng(seed), { x: 0, y: 0 }, { x: 4, y: 0 }, 2).match(/-?[\d.]+/g)!.map(Number);
      expect(Math.max(...nums.map(Math.abs))).toBeLessThan(5);
    }
  });

  it('keeps the number of pencil lines bounded on huge boxes', () => {
    expect(hachure(rng(1), { x: 0, y: 0, w: 50_000, h: 50_000 }).split('M').length).toBeLessThan(1000);
  });
});

describe('text direction', () => {
  it.each([
    ['مرحبا', 'ar', 'rtl'], ['Hello', 'ar', 'ltr'], ['Hello مرحبا', 'ar', 'rtl'], ['123', 'ar', 'rtl'], ['', 'ar', 'rtl'], ['١٢٣', 'ar', 'rtl'],
    ['Hello', 'en', 'ltr'], ['مرحبا', 'en', 'rtl'], ['Hello مرحبا', 'en', 'ltr'], ['123', 'en', 'ltr'], ['', 'en', 'ltr'],
  ] as const)('%s in an %s field reads %s', (s, lang, dir) => expect(textDir(s, lang)).toBe(dir));

  const iso = (s: string) => isolate(s, 'rtl').replaceAll('\u2066', '[').replaceAll('\u2069', ']');
  it.each([
    ['بسعر 50% فقط', 'بسعر [50%] فقط'],
    ['لغة C++ و Next.js.', 'لغة [C++] و [Next.js].'],
    ['نسخة 18.0 beta (جديدة)', 'نسخة [18.0 beta] (جديدة)'],
    ['في 2026-12-23، صباحًا', 'في [2026-12-23]، صباحًا'],
    ['هاتف +966 50 123 4567.', 'هاتف [+966 50 123 4567].'],
    ['من 10 20 30', 'من [10] [20] [30]'],
    ['الدالة f(x) هنا', 'الدالة [f(x)] هنا'],
    ['وAB-2', 'و[AB-2]'],
    ['٣ كتب', '٣ كتب'],
  ])('isolates the Latin parts of %s', (s, out) => expect(iso(s)).toBe(out));

  it('stays fast on long runs of signs', () => {
    const start = performance.now();
    for (const s of ['-', '+1(', 'a!', '(a', 'ا.', '- ']) for (const dir of ['rtl', 'ltr'] as const) isolate(`ا${s.repeat(20_000 / s.length)}`, dir);
    expect(performance.now() - start).toBeLessThan(500);
  });

  it('isolates Arabic phrases inside English and nothing else', () => {
    expect(isolate('see «دليل الأسلوب», 3 of them', 'ltr')).toBe('see «\u2067دليل الأسلوب\u2069», 3 of them');
    expect(isolate('plain text', 'ltr')).toBe('plain text');
  });

  it('puts the script of the language first in the hand font', () => {
    expect(fontStack('hand', 'ar')).toMatch(/^'Aref Ruqaa','Patrick Hand'/);
    expect(fontStack('hand', 'en')).toMatch(/^'Patrick Hand','Aref Ruqaa'/);
    expect(fontStack('hand', 'ar', 'body')).toMatch(/^'Tajawal'/);
    expect(fontStack('hand', 'en', 'body')).toMatch(/^'Patrick Hand'/);
  });
});

describe('layoutText', () => {
  const wrap = (s: string, maxWidth?: number) => layoutText(s, { font: 'sans', size: 20, lang: 'ar', maxWidth }).lines.map((l) => l.s);

  it('wraps at spaces, 10 units per letter', () => {
    expect(wrap('واحد اثنان ثلاثة', 110)).toEqual(['واحد اثنان', 'ثلاثة']);
    expect(wrap('واحد اثنان ثلاثة')).toEqual(['واحد اثنان ثلاثة']);
  });

  it('keeps written line breaks and empty lines', () => {
    expect(wrap('a\n\nb\r\nc', 200)).toEqual(['a', '', 'b', 'c']);
    expect(wrap('', 200)).toEqual(['']);
  });

  it('breaks a long word between letters, never before its marks', () => {
    const lines = wrap('كَتَبَتْهُمَا', 30);
    expect(lines.join('')).toBe('كَتَبَتْهُمَا');
    for (const l of lines) expect(l).not.toMatch(/^[\u064B-\u0652]/);
  });

  it('is quick with a word that never ends', () => {
    const word = 'x'.repeat(20_000);
    const start = performance.now();
    const lines = wrap(word, 100);
    expect(performance.now() - start).toBeLessThan(500);
    expect(lines.join('')).toBe(word);
    expect(lines.slice(0, -1).every((l) => l.length === 10)).toBe(true);
  });

  it('never loses a letter when even one does not fit', () => {
    expect(wrap('abc', 1).join('')).toBe('abc');
  });

  it('keeps a phone number and no-break spaces together', () => {
    expect(wrap('هاتف +966 50 123', 120)).toEqual(['هاتف', '+966 50 123']);
    expect(wrap('ab c\u00A0d', 30)).toEqual(['ab', 'c\u00A0d']);
  });

  it('reports sizes that add up and a baseline inside the line', () => {
    const l = layoutText('aa\nbbbb', { font: 'sans', size: 20, lang: 'en' });
    expect(l.w).toBe(40);
    expect(l.h).toBeCloseTo(l.lineH * 2);
    expect(l.ascent).toBeGreaterThan(0);
    expect(l.ascent).toBeLessThan(l.lineH);
  });
});

describe('normalizeSearch', () => {
  it.each([
    ['الحَمْدُ', 'الحمد'], ['كتـــاب', 'كتاب'], ['أحمد إلى آدم ٱلله', 'احمد الي ادم الله'], ['مدرسة مؤمن شاطئ', 'مدرسه مومن شاطي'],
    ['١٢٣ ۴۵۶', '123 456'], ['  Hello   WORLD ', 'hello world'], ['\u2066C++\u2069', 'c++'], ['ﻻ', 'لا'],
  ])('%s becomes %s', (s, out) => expect(normalizeSearch(s)).toBe(out));
});

describe('opsFor', () => {
  it.each(KINDS)('draws a %s in every style and size without broken numbers', (kind) => {
    for (const fillStyle of ['none', 'hachure', 'cross', 'dots', 'solid'] as FillStyle[]) {
      for (const strokeStyle of ['solid', 'dashed', 'dotted'] as const) {
        for (const roughness of [0, 1, 2]) {
          for (const [w, h] of [[300, 120], [2, 2], [0, 0]]) {
            const ops = draw(shape({ kind, fillStyle, strokeStyle, roughness, w, h }));
            expect(JSON.stringify(ops)).not.toMatch(/NaN|Infinity|null|undefined/);
          }
        }
      }
    }
  });

  it('draws every other element without broken numbers', () => {
    const all: El[] = [
      note(), text({ underline: true }), pen(), pen({ mode: 'marker' }), pen({ mode: 'reed' }), pen({ mode: 'reed', pts: [0, 0, 0.5] }), pen({ pts: [] }),
      line({ kind: 'sync', startHead: 'dot', endHead: 'diamond', label: bi('تسمية', 'label') }), line({ pts: [0, 0, 0, 0] }), table(), legend(), timeline(),
      { ...base(), type: 'frame', title: bi('إطار', 'Frame') }, { ...base(), type: 'image', fileId: 'f', alt: bi() },
    ];
    for (const lang of ['ar', 'en'] as const) for (const el of all) expect(JSON.stringify(opsFor(el, ctxOf(all, lang)))).not.toMatch(/NaN|Infinity|null|undefined/);
  });

  it('draws clean single strokes at zero roughness and two passes at one', () => {
    const outline = (o: Partial<ShapeEl>) => paths(draw(shape(o)))[0].d.split('M').length - 1;
    expect(outline({ roughness: 0 })).toBe(1);
    expect(outline({ roughness: 1 })).toBe(8);
    expect(outline({ roughness: 1, strokeStyle: 'dashed' })).toBe(4);
  });

  it('lets a status decide the fill, and only "blocked" the outline', () => {
    const [fill, outline] = paths(draw(shape({ status: 'done', fill: '#d0bfff', stroke: INK })));
    expect(fill).toMatchObject({ stroke: STATUS.done.fill, sw: 2.2 });
    expect(fill.clip).toBeTruthy();
    expect(outline.stroke).toBe(INK);
    expect(paths(draw(shape({ status: 'blocked' })))[1].stroke).toBe(STATUS.blocked.stroke);
    expect(paths(draw(shape({ status: 'plain', fillStyle: 'solid' })))).toHaveLength(1);
  });

  it('paints notes as flat paper with the outline of their status', () => {
    const [paper, outline] = paths(draw(note({ status: 'ready' })));
    expect(paper).toMatchObject({ fill: STATUS.ready.fill, alpha: 0.92 });
    expect(outline.stroke).toBe(STATUS.ready.stroke);
  });

  it('gives text a halo over pencil lines only', () => {
    expect(texts(draw(shape({ fillStyle: 'hachure' })))[0].halo).toBe(paperColor('light'));
    expect(texts(draw(shape({ fillStyle: 'hachure' }), 'ar', { theme: 'chalk' }))[0].halo).toBe(paperColor('chalk'));
    expect(texts(draw(shape({ fillStyle: 'solid' })))[0].halo).toBeUndefined();
    expect(texts(draw(shape()))[0].halo).toBeUndefined();
  });

  it('writes in paper colour on dark paint', () => {
    expect(texts(draw(shape({ fillStyle: 'solid', fill: '#1864ab' })))[0].fill).toBe(paperColor('light'));
  });

  it('aligns by reading direction and falls back to the other language', () => {
    const el = note({ title: bi('عنوان', ''), body: bi('', '') });
    expect(texts(draw(el))[0]).toMatchObject({ anchor: 'right', dir: 'rtl' });
    expect(texts(draw(el, 'en'))[0]).toMatchObject({ s: 'عنوان', dir: 'rtl' });
    expect(texts(draw(note(), 'en'))[0]).toMatchObject({ anchor: 'left', dir: 'ltr', s: 'Title' });
  });

  it('uses the colour and dash of the line kind until another colour is picked', () => {
    expect(paths(draw(line({ kind: 'return' })))[0]).toMatchObject({ stroke: '#e03131', dash: [9, 8] });
    expect(paths(draw(line({ kind: 'return', stroke: '#6741d9' })))[0].stroke).toBe('#6741d9');
  });

  it('puts paper under the label of a line, before its text', () => {
    const ops = draw(line({ label: bi('نعم', 'yes') }));
    const at = ops.findIndex((o) => o.t === 'text');
    expect(ops[at - 1]).toMatchObject({ t: 'path', fill: paperColor('light') });
  });

  it('starts tables on the right in Arabic and on the left in English', () => {
    const x = (lang: Lang) => texts(draw(table({ header: false }), lang)).find((o) => ['أ', 'A'].includes(bare(o.s)))!.x;
    expect(x('ar')).toBeGreaterThan(280);
    expect(x('en')).toBeLessThan(20);
  });

  it('runs time in reading direction', () => {
    const x = (lang: Lang, s: string) => texts(draw(timeline(), lang)).find((o) => o.s === s)!.x;
    expect(x('ar', 'الآن')).toBeGreaterThan(x('ar', 'لاحقًا'));
    expect(x('en', 'Now')).toBeLessThan(x('en', 'Later'));
  });

  it('blends the marker on white paper only', () => {
    const marker = pen({ mode: 'marker' });
    expect(paths(draw(marker))[0]).toMatchObject({ blend: 'multiply', alpha: 0.35 });
    expect(paths(draw(marker, 'ar', { theme: 'dark' }))[0].blend).toBeUndefined();
  });

  it('draws the reed thick across the nib, thin along it, with every strip the same way round', () => {
    const width = (dx: number, dy: number) => {
      const d = paths(draw(pen({ mode: 'reed', strokeWidth: 4, pts: [0, 0, 0.5, dx / 2, dy / 2, 0.5, dx, dy, 0.5] })))[0].d;
      const p = d.match(/-?[\d.]+/g)!.map(Number);
      let area = 0;
      for (let i = 0; i < p.length; i += 2) area += p[i] * p[(i + 3) % p.length] - p[(i + 2) % p.length] * p[i + 1];
      return Math.abs(area / 2) / Math.hypot(dx, dy);
    };
    const horizontal = width(100, 0);
    const vertical = width(0, 100);
    expect(horizontal).toBeGreaterThan(vertical * 1.3);
    expect(width(57.4, -81.9)).toBeLessThan(1);

    const loop = Array.from({ length: 30 }, (_, i) => [50 + 40 * Math.cos(i / 4), 50 + 40 * Math.sin(i / 4), 0.5]).flat();
    const strips = paths(draw(pen({ mode: 'reed', pts: loop })))[0].d.split('Z').filter((s) => s.trim());
    const signs = strips.map((s) => {
      const p = s.match(/-?[\d.]+/g)!.map(Number);
      let area = 0;
      for (let i = 0; i < p.length; i += 2) area += p[i] * p[(i + 3) % p.length] - p[(i + 2) % p.length] * p[i + 1];
      return Math.sign(area);
    });
    expect(strips.length).toBeGreaterThan(2);
    expect(new Set(signs).size).toBe(1);
  });
});

describe('the cache', () => {
  it('returns the same primitives until something they depend on changes', () => {
    const el = shape();
    const first = draw(el);
    expect(draw(el)).toBe(first);
    expect(draw(el, 'en')).not.toBe(first);
    expect(draw(el, 'ar', { theme: 'dark' })).not.toBe(first);
    expect(draw(el)).toBe(first);
    expect(draw({ ...el })).not.toBe(first);
  });

  it('follows the shapes a line is bound to', () => {
    const a = shape({ id: 'a' });
    const b = shape({ id: 'b', x: 600 });
    const l = line({ start: { id: 'a', fx: 0.5, fy: 0.5 }, end: { id: 'b', fx: 0.5, fy: 0.5 } });
    const first = opsFor(l, ctxOf([a, b, l]));
    expect(opsFor(l, ctxOf([a, b, l]))).toBe(first);
    expect(opsFor(l, ctxOf([a, { ...b, y: 400 }, l]))).not.toBe(first);
  });

  it('keeps a legend in step with the statuses, line kinds and names in use', () => {
    const key = legend();
    const names = (els: El[], o: Partial<RenderCtx> = {}) => texts(opsFor(key, ctxOf(els, 'en', o))).map((t) => t.s);
    expect(names([key, shape({ status: 'done' }), line({ kind: 'plain' })])).toEqual(['Done']);
    expect(names([key, shape({ status: 'done' }), line({ kind: 'return' })])).toEqual(['Done', 'Return with notes']);
    expect(names([key, shape({ status: 'done' })], { statusNames: { done: bi('تمّ', 'Shipped') } })).toEqual(['Shipped']);
    expect(names([key]).length).toBeGreaterThan(5);
  });

  it('is dropped when fonts arrive', () => {
    const el = shape();
    const first = draw(el);
    const before = fontsVersion();
    setMeasurer({ width: (s, font) => (s.replace(marks, '').length * sizeOf(font)) / 2, metrics: (font) => ({ ascent: sizeOf(font), descent: sizeOf(font) * 0.3 }) });
    expect(fontsVersion()).toBeGreaterThan(before);
    expect(draw(el)).not.toBe(first);
  });

  it('leaves out only the text that is being edited, without keeping that drawing', () => {
    const el = shape();
    const editing = texts(draw(el, 'en', { hide: { id: el.id, field: 'title' } })).map((t) => t.s);
    expect(editing).toEqual(['Detail']);
    expect(texts(draw(el, 'en')).map((t) => t.s)).toEqual(['Title', 'Detail']);
  });
});

describe('sizes', () => {
  it('asks for more height as the text grows', () => {
    const small = measureEl(shape(), 'en').h;
    const long = measureEl(shape({ body: bi('', 'word '.repeat(60)) }), 'en').h;
    expect(long).toBeGreaterThan(small * 2);
    expect(measureEl(note({ body: bi('', 'word '.repeat(60)) }), 'en').h).toBeGreaterThan(measureEl(note(), 'en').h);
  });

  it('is a size at which the text is not shrunk', () => {
    for (const kind of KINDS) {
      const el = shape({ kind, w: 260, body: bi('', 'word '.repeat(30)) });
      const fitted = { ...el, h: measureEl(el, 'en').h };
      expect(texts(draw(fitted, 'en'))[0].size, kind).toBe(20);
    }
  });

  it('writes smaller when a box cannot hold the text of the other language', () => {
    const el = shape({ h: 60, body: bi('', 'word '.repeat(20)) });
    expect(texts(draw(el, 'en'))[0].size).toBeLessThan(20);
  });

  it('measures free text exactly', () => {
    expect(measureEl(text({ text: bi('', 'four') }), 'en').w).toBe(40);
    expect(measureEl(text({ text: bi('', 'four four'), autoWidth: false, w: 50 }), 'en').h).toBeGreaterThan(50);
  });

  it('grows table rows but never shrinks them', () => {
    const el = table({ cells: [[bi('', 'A'), bi('', 'B')], [bi('', 'word '.repeat(12)), bi()]] });
    const [first, second] = rowHeights(el, 'en');
    expect(first).toBe(40);
    expect(second).toBeGreaterThan(60);
    expect(measureEl(el, 'en').h).toBe(first + second);
  });

  it('knows where an empty field will be written', () => {
    const el = shape({ title: bi(), body: bi() });
    const block = textBlock(el, { field: 'title' }, ctxOf([el]));
    expect(block?.box.y).toBeGreaterThan(0);
    expect(block?.box.h).toBeCloseTo(block!.layout.lineH);
    expect(textBlock(table({ cells: [[bi(), bi()], [bi(), bi()]] }), { field: 'cell', item: '1,0' }, ctxOf([]))?.box.y).toBeGreaterThan(40);
    expect(textBlock(line(), { field: 'label' }, ctxOf([]))?.anchor).toBe('center');
    expect(textBlock(el, { field: 'tag' }, ctxOf([el]))).toBeNull();
  });

  it('tilts notes slightly, the other way in a mirrored board, and nothing else', () => {
    const el = note({ seed: 42 });
    expect(Math.abs(drawAngle(el, 'ar'))).toBeLessThan(0.022);
    expect(drawAngle(el, 'ar')).toBeCloseTo(-drawAngle(el, 'en'));
    expect(drawAngle(note({ roughness: 0 }), 'ar')).toBe(0);
    expect(drawAngle(shape({ angle: 1 }), 'ar')).toBe(1);
  });

  it('includes labels in the bounds of a line', () => {
    const el = line({ pts: [0, 0, 20, 0], label: bi('', 'a rather long label') });
    expect(paintedBox(el, ctxOf([el], 'en')).w).toBeGreaterThan(140);
    expect(sceneBox([el], ctxOf([el], 'en'))!.w).toBeGreaterThan(140);
    expect(sceneBox([], ctxOf([]))).toBeNull();
  });
});

describe('svg', () => {
  const scene = (elements: El[], o: Partial<Scene> = {}): Scene => ({
    format: 'freedraw', v: 1, title: 'x', settings: { baseLang: 'ar', paper: 'dots', statusNames: {} }, elements, files: {}, ...o,
  });

  it('escapes everything that people typed', async () => {
    const el = shape({ title: bi('<script>alert(1)</script>', ''), stroke: '"/><script>', link: 'https://example.com/?a="b"&c' });
    const svg = await sceneToSvg(scene([el], { title: '</title><script>' }), { lang: 'ar', theme: 'light' });
    expect(svg).not.toContain('<script');
    expect(svg).toContain('href="https://example.com/?a=&quot;b&quot;&amp;c"');
  });

  it('ignores links and pictures that are not safe', async () => {
    const image: El = { ...base(), type: 'image', fileId: 'f', alt: bi() };
    const files = { f: { id: 'f', mime: 'image/png' as const, dataUrl: 'https://example.com/pixel.png', w: 1, h: 1 } };
    const svg = await sceneToSvg(scene([shape({ link: 'javascript:alert(1)' }), image], { files }), { lang: 'ar', theme: 'light' });
    expect(svg).not.toMatch(/javascript|pixel|<a |<image/);
  });

  it('names clip paths after their content, so drawings can share a page', () => {
    const el = shape({ fillStyle: 'hachure' });
    const out = opsToSvg(draw(el));
    const id = /<clipPath id="([^"]+)"/.exec(out)![1];
    expect(out).toContain(`clip-path="url(#${id})"`);
    expect(opsToSvg(draw(el))).toBe(out);
    expect(opsToSvg(draw({ ...el, x: 5 }))).not.toContain(id);
  });

  it('anchors right-to-left text at its start', () => {
    const out = opsToSvg(draw(text()));
    expect(out).toMatch(/text-anchor="start"[^>]*direction="rtl"/);
  });

  it('mirrors the board for its other language and leaves the paper out on request', async () => {
    const s = scene([shape({ x: 100 })]);
    const viewBox = async (lang: Lang) => /viewBox="(\S+)/.exec(await sceneToSvg(s, { lang, theme: 'light', padding: 0 }))![1];
    expect(await viewBox('ar')).toBe('100');
    expect(await viewBox('en')).toBe('-400');
    expect(await sceneToSvg(s, { lang: 'ar', theme: 'light', background: false })).not.toContain('<rect');
    for (const paper of ['dots', 'grid', 'lines', 'script'] as const) {
      expect(await sceneToSvg(s, { lang: 'ar', theme: 'dark', paper })).toContain(`url(#fd-${paper})`);
    }
  });
});

describe('paintScene', () => {
  const calls: string[] = [];
  const state: Record<string, unknown> = {};
  const ctx = new Proxy(state, {
    get: (t, k: string) => (k in t ? t[k] : (...args: unknown[]) => void calls.push(k === 'fillText' ? `fillText ${String(t.direction)} ${String(args[0])}` : k)),
    set: (t, k: string, v) => ((t[k] = v), true),
  }) as unknown as CanvasRenderingContext2D;
  beforeAll(() => vi.stubGlobal('Path2D', class { constructor(readonly d: string) {} }));
  afterAll(() => vi.unstubAllGlobals());
  beforeEach(() => (calls.length = 0));

  const paint = (els: El[], camera = { x: 0, y: 0, z: 1 }, skip?: ReadonlySet<string>, lang: Lang = 'ar') =>
    paintScene(ctx, { els, camera, viewport: { w: 800, h: 600 }, dpr: 1, rctx: ctxOf(els, lang), paper: null, images: { get: () => null }, skip });
  const written = () => calls.filter((c) => c.startsWith('fillText')).map(bare);

  it('draws only what the camera sees', () => {
    paint([shape(), shape({ x: 5000, title: bi('بعيد', '') })]);
    expect(written().join()).toContain('عنوان');
    expect(written().join()).not.toContain('بعيد');
  });

  it('sets the direction of every line it writes', () => {
    paint([note({ title: bi('عنوان', ''), body: bi('', ''), tag: 'v1 beta' })]);
    expect(written()).toEqual(['fillText rtl عنوان', 'fillText ltr v1 beta']);
  });

  it('leaves out skipped and deleted elements', () => {
    paint([shape({ id: 'a' }), shape({ deleted: true })], undefined, new Set(['a']));
    expect(written()).toEqual([]);
  });

  it('stops writing letters nobody could read', () => {
    paint([shape()], { x: 0, y: 0, z: 0.05 });
    expect(written()).toEqual([]);
    expect(calls).toContain('fillRect');
  });
});
