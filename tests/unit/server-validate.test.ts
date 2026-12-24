import { describe, expect, it } from 'vitest';
import { elementSchema, settingsSchema, sniffImage } from '@/server/validate';
import { EVERY_TYPE, SETTINGS, shape } from './server-kit';

const accepts = (value: unknown) => elementSchema.safeParse(value).success;
const byType = (type: string) => EVERY_TYPE.find((el) => el.type === type)!;

describe('elements', () => {
  it.each(EVERY_TYPE.map((el) => [el.type, el] as const))('keeps a valid %s unchanged', (_type, el) => {
    expect(elementSchema.parse(el)).toEqual(el);
  });

  it('strips keys it does not know', () => {
    const el = { ...shape('a'), onclick: 'x', __proto__: { polluted: true } };
    expect(Object.keys(elementSchema.parse(el)).sort()).toEqual(Object.keys(shape('a')).sort());
  });

  it.each([
    ['numbers', { x: Infinity }], ['numbers', { w: NaN }], ['numbers', { y: 1e9 }], ['numbers', { version: 1.5 }],
    ['numbers', { version: -1 }], ['numbers', { opacity: 101 }], ['numbers', { x: '5' }], ['numbers', { fontSize: 0 }],
    ['colours', { stroke: 'red' }], ['colours', { fill: '#fff' }], ['colours', { fill: '#a5d8ff"onload=' }],
    ['ids', { id: '' }], ['ids', { id: 'x'.repeat(41) }], ['ids', { id: 'a/b' }], ['ids', { groups: ['<b>'] }],
    ['ids', { frame: '' }], ['links', { link: 'javascript:alert(1)' }], ['links', { link: ' JaVaScRiPt:alert(1)' }],
    ['links', { link: 'data:text/html,x' }], ['links', { link: '//example.com' }], ['links', { link: '' }],
    ['texts', { title: { ar: 'x'.repeat(20_001), en: '' } }], ['texts', { title: { ar: 'x' } }], ['texts', { title: 'x' }],
    ['choices', { kind: 'blob' }], ['choices', { type: 'script' }], ['choices', { status: 'late' }],
    ['choices', { badge: { status: 'done' } }], ['order', { z: '' }], ['order', { z: 'a b' }],
  ])('checks %s: %j', (_what, change) => {
    expect(accepts({ ...shape('a'), ...change })).toBe(false);
  });

  // Boards are plain objects in the browser: these would find something there that is no element.
  it.each(['constructor', '__proto__', 'toString', 'valueOf', 'hasOwnProperty', '__defineGetter__'])('refuses the id %s everywhere', (id) => {
    const line = byType('line');
    for (const change of [{ id }, { frame: id }, { groups: [id] }]) expect(accepts({ ...shape('a'), ...change })).toBe(false);
    for (const end of ['start', 'end']) expect(accepts({ ...line, [end]: { id, fx: 0, fy: 0 } })).toBe(false);
    expect(accepts({ ...byType('image'), fileId: id })).toBe(false);
  });

  it('allows the three kinds of links', () => {
    for (const link of ['http://example.com', 'https://example.com/مسار?x=1#y', 'mailto:someone@example.com', null]) {
      expect(accepts(shape('a', { link }))).toBe(true);
    }
  });

  it('checks the points of strokes and lines', () => {
    const pen = byType('pen');
    const line = byType('line');
    expect(accepts({ ...pen, pts: Array(6_000).fill(1) })).toBe(true);
    for (const pts of [[], [1, 2], [1, 2, 3, 4], Array(6_003).fill(1), [1, 2, null]]) expect(accepts({ ...pen, pts })).toBe(false);
    for (const pts of [[1, 2], [1, 2, 3], Array(4_002).fill(1)]) expect(accepts({ ...line, pts })).toBe(false);
  });

  it('wants tables whose cells match their rows and columns', () => {
    const table = byType('table');
    expect(accepts({ ...table, rows: [25] })).toBe(false);
    expect(accepts({ ...table, cols: [50, 50, 50] })).toBe(false);
    expect(accepts({ ...table, cells: [[], []] })).toBe(false);
  });
});

it('checks the board settings', () => {
  const names = { ...SETTINGS, statusNames: { done: { ar: 'تم', en: 'Done' } } };
  expect(settingsSchema.parse(names)).toEqual(names);
  for (const change of [{ paper: 'stars' }, { baseLang: 'fr' }, { statusNames: { late: { ar: '', en: '' } } }]) {
    expect(settingsSchema.safeParse({ ...SETTINGS, ...change }).success).toBe(false);
  }
});

it('recognises pictures by their first bytes', () => {
  const bytes = (s: string) => new Uint8Array([...s].map((c) => c.charCodeAt(0)));
  expect(sniffImage(bytes('RIFF\0\0\0\0WEBPVP8 '))).toBe('image/webp');
  expect(sniffImage(bytes('RIFF\0\0\0\0WAVEfmt '))).toBeNull();
  expect(sniffImage(bytes('<svg xmlns="'))).toBeNull();
});
