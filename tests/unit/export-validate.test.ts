import { describe, expect, it } from 'vitest';
import type { ImageEl, LineEl, PenEl, ShapeEl, TableEl } from '@/engine/types';
import { rng } from '@/engine/sketch';
import { parseColor, parseElements, parseLink, parseScene } from '@/export/validate';
import { elementSchema, settingsSchema } from '@/server/validate';
import { EVERY_TYPE, SETTINGS, shape } from './server-kit';

const board = (elements: unknown[], more: object = {}) => ({ format: 'freedraw', v: 1, title: 'لوحة', settings: SETTINGS, elements, files: {}, ...more });
const one = <T>(el: object) => parseElements([el])[0] as T;

/** Whatever comes out has to be something the server stores without complaint. */
function storable(elements: unknown[]) {
  for (const el of elements) {
    const result = elementSchema.safeParse(el);
    expect(result.error?.issues ?? []).toEqual([]);
  }
}

describe('boards from outside', () => {
  it('keeps every kind of element that is in order', () => {
    const scene = parseScene(board(EVERY_TYPE))!;
    expect(scene.elements).toHaveLength(EVERY_TYPE.length);
    for (const el of EVERY_TYPE) expect(scene.elements).toContainEqual({ ...el, version: 1 });
    storable(scene.elements);
  });

  it.each([null, 5, 'x', [], {}, { format: 'other', elements: [] }, { format: 'freedraw' }])('refuses %j', (value) => {
    expect(parseScene(value)).toBeNull();
  });

  it('leaves out what it does not know and what was deleted', () => {
    const els = parseElements([{ ...shape('a'), type: 'script' }, 7, null, { ...shape('b'), deleted: true }, { ...shape('c'), onclick: 'x' }]);
    expect(els.map((e) => e.id)).toEqual(['c']);
    expect(els[0]).not.toHaveProperty('onclick');
  });

  it('bounds numbers and replaces everything that is not one', () => {
    const el = one<ShapeEl>({ ...shape('a'), x: Infinity, y: 1e12, w: -5, h: '7', opacity: 400, roughness: -1, strokeWidth: NaN, fontSize: 1e9 });
    expect(el).toMatchObject({ x: 0, y: 1e7, w: 0, h: 0, opacity: 100, roughness: 0, fontSize: 2000 });
    expect(el.strokeWidth).toBeGreaterThan(0);
    storable([el]);
  });

  it('cuts strokes and lines to whole points', () => {
    const [pen, line] = ['pen', 'line'].map((type) => EVERY_TYPE.find((e) => e.type === type)!);
    expect(one<PenEl>({ ...pen, pts: [1, 2, 0.5, 4, 5, 9, 7] }).pts).toEqual([1, 2, 0.5, 4, 5, 1]);
    expect(one<PenEl>({ ...pen, pts: Array(9_000).fill(1) }).pts).toHaveLength(6_000);
    expect(one<LineEl>({ ...line, pts: [0, 0, 5, 5, 9] }).pts).toEqual([0, 0, 5, 5]);
    expect(parseElements([{ ...pen, pts: [] }, { ...line, pts: [1, 2] }])).toEqual([]);
  });

  it('fills the holes of a table', () => {
    const table = EVERY_TYPE.find((e) => e.type === 'table')!;
    const el = one<TableEl>({ ...table, cols: [50, 60], rows: [20, 20], cells: [[{ ar: 'أ', en: 'A' }], 'x'] });
    expect(el.cells).toEqual([[{ ar: 'أ', en: 'A' }, { ar: '', en: '' }], [{ ar: '', en: '' }, { ar: '', en: '' }]]);
    storable([el]);
  });

  it('refuses a few lines of text that ask for millions of cells', () => {
    const table = { ...EVERY_TYPE.find((e) => e.type === 'table')!, cols: new Array<number>(50).fill(50), rows: new Array<number>(1_000).fill(20), cells: [] };
    expect(() => parseElements(Array.from({ length: 30 }, (_, i) => ({ ...table, id: `t${i}` })))).toThrow('too_large');
    expect(parseElements([table])).toHaveLength(1);
  });

  it('gives a second element with the same id a new one', () => {
    const els = parseElements([shape('a'), shape('a'), { ...shape('b'), id: '../b' }]);
    expect(new Set(els.map((e) => e.id)).size).toBe(3);
    storable(els);
  });

  it('opens a board larger than an account takes as a whole, with the newest elements at its end', () => {
    const image = EVERY_TYPE.find((e) => e.type === 'image')!;
    const many = [...Array.from({ length: 5_002 }, (_, i) => shape(`s${i}`)), ...Array.from({ length: 250 }, (_, i) => ({ ...image, id: `i${i}` }))];
    const els = parseScene(board(many))!.elements;
    expect(els).toHaveLength(many.length);
    expect(els.filter((e) => ['s5000', 's5001', 'i249'].includes(e.id))).toHaveLength(3);
  });

  it('knows no ids that every object answers to', () => {
    const line = EVERY_TYPE.find((e) => e.type === 'line')!;
    const image = EVERY_TYPE.find((e) => e.type === 'image')!;
    for (const id of ['constructor', '__proto__', 'toString', 'valueOf', 'hasOwnProperty', '__defineGetter__']) {
      const at = { id, fx: 0.5, fy: 0.5 };
      const [el, bound] = parseElements([{ ...shape('a'), id, z: 'a0' }, { ...line, id: 'l', z: 'a1', start: at, end: at, frame: id, groups: [id, 'g'] }]);
      expect(el.id).not.toBe(id);
      expect(bound).toMatchObject({ start: null, end: null, frame: null, groups: ['g'] });
      expect(parseElements([{ ...image, fileId: id }])).toEqual([]);
    }
  });

  it('lets go of shapes and frames that are not there', () => {
    const line = EVERY_TYPE.find((e) => e.type === 'line')!;
    const at = (id: string) => ({ id, fx: 0.5, fy: 0.5 });
    const els = parseElements([shape('a'), { ...line, id: 'l1', start: at('a'), end: at('gone'), frame: 'a' }, { ...line, id: 'l2', start: at('l1'), end: null }]);
    const [l1, l2] = ['l1', 'l2'].map((id) => els.find((e) => e.id === id) as LineEl);
    expect(l1).toMatchObject({ start: at('a'), end: null, frame: null });
    expect(l2.start).toBeNull();
  });

  it('keeps the order, and makes one when the keys are useless', () => {
    expect(parseElements([shape('b', { z: 'a2' }), shape('a', { z: 'a1' })]).map((e) => e.id)).toEqual(['a', 'b']);
    const els = parseElements([shape('b', { z: '<' }), shape('a', { z: '' }), shape('c', { z: 'zz' })]);
    expect(els.map((e) => e.id)).toEqual(['b', 'a', 'c']);
    expect(els.map((e) => e.z)).toEqual(els.map((e) => e.z).toSorted());
    storable(els);
  });

  it('keeps only pictures that are pictures and that are used', () => {
    const image = EVERY_TYPE.find((e) => e.type === 'image') as ImageEl;
    const file = { id: 'x', mime: 'image/png', w: 1, h: 1 };
    const files = {
      p1: { ...file, dataUrl: 'data:image/png;base64,AAAA' }, p2: { ...file, dataUrl: 'data:image/svg+xml;base64,AAAA' },
      p3: { ...file, dataUrl: 'https://example.com/a.png' }, unused: { ...file, dataUrl: 'data:image/png;base64,AAAA' },
    };
    const scene = parseScene(board(['p1', 'p2', 'p3', '__proto__'].map((fileId) => ({ ...image, id: fileId, fileId })), { files }))!;
    expect(Object.keys(scene.files)).toEqual(['p1']);
    expect(scene.files.p1.id).toBe('p1');
  });

  it('repairs settings and cuts long titles', () => {
    const settings = { baseLang: 'fr', paper: 'stars', statusNames: { done: { ar: 'x'.repeat(500), en: 5 }, late: { ar: '', en: '' } } };
    const scene = parseScene(board([], { settings, title: 'ع'.repeat(500) }))!;
    expect(scene.title).toHaveLength(200);
    expect(scene.settings).toEqual({ baseLang: 'ar', paper: 'dots', statusNames: { done: { ar: 'x'.repeat(200), en: '' } } });
    expect(settingsSchema.safeParse(scene.settings).success).toBe(true);
  });

  it('turns any rubbish into something the server accepts', () => {
    const next = rng(7);
    const junk = [null, undefined, -1, 1e300, NaN, '', 'x', '<b>', 'a b', [], [[]], {}, { ar: 1 }, { id: 'a' }, true, [1, 2, 3, 4], ['a', 'a'], 'x'.repeat(30_000)];
    for (let i = 0; i < 1_500; i++) {
      const el: Record<string, unknown> = { ...EVERY_TYPE[Math.floor(next() * EVERY_TYPE.length)] };
      for (const key of Object.keys(el)) if (key !== 'type' && next() < 0.35) el[key] = junk[Math.floor(next() * junk.length)];
      storable(parseElements([el]));
    }
  });
});

describe('single values', () => {
  it.each([
    ['https://example.com/مسار', true], ['http://example.com', true], ['mailto:a@example.com', true], ['javascript:alert(1)', false], ['JAVASCRIPT:alert(1)', false],
    [' javascript:alert(1)', false], ['java\nscript:alert(1)', false], ['data:text/html,x', false], ['file:///c:/x', false], ['//example.com', false],
    ['/w/abc', false], ['', false], [null, false], [`https://example.com/${'x'.repeat(3_000)}`, false],
  ])('link %j: %s', (link, safe) => {
    expect(parseLink(link)).toBe(safe ? link : null);
  });

  it('accepts colours only as numbers', () => {
    expect(['#ABC', '#A5D8FF', 'red', 'url(#x)', '#12345', 5].map((c) => parseColor(c, '#000000'))).toEqual(['#aabbcc', '#a5d8ff', '#000000', '#000000', '#000000', '#000000']);
  });
});
