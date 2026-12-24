import { inflateSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { LineEl, Scene } from '@/engine/types';
import { concat, deflate, inflate, u32, utf8 } from '@/export/binary';
import { exportHtml } from '@/export/html';
import { type PdfPage, readingOrder, writePdf } from '@/export/pdf';
import { boardInPng, isPng, pngChunks, withChunks } from '@/export/png';
import { exportFile, fileName } from '@/export/save';
import { boardInSvg, exportSvg } from '@/export/svg';
import { parseScene } from '@/export/validate';
import { mirrorBox, subset, titleIn, viewOf } from '@/export/view';
import { EVERY_TYPE, SETTINGS, shape } from './server-kit';

const EVIL = '</script><script>alert(1)</script>';
const scene = (elements: Scene['elements'], more: Partial<Scene> = {}): Scene => ({ format: 'freedraw', v: 1, title: 'لوحة', settings: SETTINGS, elements, files: {}, ...more });
const line = EVERY_TYPE.find((e) => e.type === 'line') as LineEl;

// Fonts come from the app; here they are missing, as they are offline on a first visit.
beforeAll(() => void vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 404 }))));
afterAll(() => void vi.unstubAllGlobals());

describe('file names', () => {
  it.each([
    ['خطة الرحلة', 'image/png', 'خطة الرحلة.png'], ['تقرير / الربع: الأول', 'application/pdf', 'تقرير الربع الأول.pdf'], ['', 'text/html', 'freedraw.html'],
    ['con', 'image/svg+xml', 'freedraw.svg'], ['../../etc', 'application/json', 'etc.json'], ['\u202Egnp.exe', 'video/mp4', 'gnp.exe.mp4'],
    ['سطر\nثانٍ', 'video/webm;codecs=vp9', 'سطر ثانٍ.webm'], [' . ', 'application/x-freedraw+json', 'freedraw.freedraw'],
  ])('%j as %s', (title, type, name) => {
    expect(fileName(title, type)).toBe(name);
  });

  it('keeps long names short without cutting a letter in half', () => {
    const name = fileName('😀'.repeat(200), 'image/png');
    expect(name).toBe(`${'😀'.repeat(80)}.png`);
  });
});

describe('the part of a board that is exported', () => {
  const at = (id: string) => ({ id, fx: 0.5, fy: 0.5 });

  it('leaves out deleted elements and pictures nobody uses', () => {
    const part = subset(scene([shape('a'), shape('b', { deleted: true })], { files: { x: { id: 'x', mime: 'image/png', dataUrl: '', w: 1, h: 1 } } }));
    expect(part.elements.map((e) => e.id)).toEqual(['a']);
    expect(part.files).toEqual({});
  });

  it('keeps an arrow in its place when its shape stays behind', () => {
    const [a, b] = [shape('a', { x: 0, y: 0, w: 100, h: 100 }), shape('b', { x: 400, y: 0, w: 100, h: 100 })];
    const part = subset(scene([a, b, { ...line, id: 'l', start: at('a'), end: at('b') }]), ['a', 'l']);
    const l = part.elements.find((e) => e.id === 'l') as LineEl;
    expect([l.start?.id, l.end]).toEqual(['a', null]);
    expect(l.x + l.pts.at(-2)!).toBeGreaterThan(350);
  });

  it('brings along what is inside a chosen frame', () => {
    const frame = EVERY_TYPE.find((e) => e.type === 'frame')!;
    const part = subset(scene([{ ...frame, id: 'f' }, shape('a', { frame: 'f' }), shape('b')]), ['f']);
    expect(part.elements.map((e) => e.id).sort()).toEqual(['a', 'f']);
  });

  it('shows the mirrored board in the other language', () => {
    const board = scene([shape('a', { x: 100, w: 50 })]);
    const [ar, en] = (['ar', 'en'] as const).map((lang) => viewOf(board, { lang, theme: 'light' }));
    expect(ar.els[0].x).toBe(100);
    expect(en.els[0].x).toBe(-150);
    expect(en.box.x).toBeCloseTo(mirrorBox(ar.box).x);
  });

  it('translates the title through the heading that repeats it', () => {
    const words = EVERY_TYPE.find((e) => e.type === 'text')!;
    const board = scene([{ ...words, type: 'text', text: { ar: 'لوحة', en: 'Board' } } as Scene['elements'][number]]);
    expect([titleIn(board, 'ar'), titleIn(board, 'en'), titleIn(scene([]), 'en'), titleIn(scene([], { title: ' ' }), 'en')]).toEqual(['لوحة', 'Board', 'لوحة', 'Untitled board']);
  });
});

describe('compression', () => {
  it('returns what went in, and refuses to unpack without a limit', async () => {
    const packed = await deflate([utf8('مرحبا'), new Uint8Array(1_000_000)]);
    expect(packed.length).toBeLessThan(5_000);
    expect(await inflate(packed, 2_000_000)).toEqual(concat([utf8('مرحبا'), new Uint8Array(1_000_000)]));
    await expect(inflate(packed, 1_000)).rejects.toThrow(RangeError);
  });
});

describe('PNG', () => {
  const chunk = (type: string, data: Uint8Array) => concat([u32(data.length), utf8(type), data, u32(0)]);
  const plain = concat([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', new Uint8Array(13)), chunk('IDAT', new Uint8Array(3)), chunk('IEND', new Uint8Array())]);
  const text = (body: Uint8Array) => chunk('iTXt', concat([utf8('freedraw\0'), body]));

  it('puts chunks behind the header and leaves the rest alone', () => {
    const png = withChunks(plain, [chunk('pHYs', new Uint8Array(9))]);
    expect(pngChunks(png).map((c) => c.type)).toEqual(['IHDR', 'pHYs', 'IDAT', 'IEND']);
    expect(png.length).toBe(plain.length + 21);
  });

  it('finds the board, packed or not, also after an editor added a language', async () => {
    const json = '{"title":"لوحة"}';
    const packed = concat([new Uint8Array([1, 0]), utf8('ar\0لوحة\0'), await deflate([utf8(json)])]);
    const open = concat([new Uint8Array([0, 0, 0, 0]), utf8(json)]);
    for (const body of [packed, open]) expect(await boardInPng(withChunks(plain, [text(body)]))).toBe(json);
    expect(await boardInPng(plain)).toBeNull();
  });

  it('survives files that end too early', async () => {
    expect(isPng(plain.subarray(0, 4))).toBe(false);
    expect(pngChunks(plain.subarray(0, 40)).map((c) => c.type)).toEqual(['IHDR']);
    expect(await boardInPng(plain.subarray(0, 40))).toBeNull();
  });
});

describe('PDF', () => {
  const page = (w: number, h: number, more: Partial<PdfPage> = {}): PdfPage => ({ w, h, image: { w: 2, h: 2, filter: 'FlateDecode', data: new Uint8Array([1, 2, 3]) }, links: [], ...more });
  const latin = (b: Uint8Array) => Buffer.from(b).toString('latin1');
  const date = new Date('2026-01-02T03:04:05Z');

  it('has a table of contents whose every address is right', () => {
    const pdf = latin(writePdf([page(600, 400), page(300.456, 900)], 'لوحة', 'ar', date));
    expect(pdf.startsWith('%PDF-1.5\n%')).toBe(true);
    expect(pdf.endsWith('%%EOF\n')).toBe(true);
    const start = Number(/startxref\n(\d+)\n/.exec(pdf)![1]);
    expect(pdf.slice(start, start + 4)).toBe('xref');
    const rows = pdf.slice(start).split('\n').filter((r) => / 00000 n $/.test(r));
    expect(rows).toHaveLength(3 + 2 * 3);
    // Readers count on exactly 20 bytes per row, line break included.
    rows.forEach((row, i) => {
      expect(row).toHaveLength(19);
      expect(pdf.slice(Number(row.slice(0, 10))).startsWith(`${i + 1} 0 obj\n`)).toBe(true);
    });
    expect(pdf).toContain(`/Size ${rows.length + 1} /Root 1 0 R /Info 3 0 R`);
  });

  it('gives every page its own size and picture', () => {
    const pdf = latin(writePdf([page(600, 400), page(300.456, 900)], 'x', 'en', date));
    expect([...pdf.matchAll(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g)].map((m) => [m[1], m[2]])).toEqual([['600', '400'], ['300.46', '900']]);
    expect(pdf).toContain('/Count 2 /Kids [4 0 R 7 0 R]');
    expect(pdf).toContain('/Board 6 0 R');
    expect(pdf).toContain('/Board 9 0 R');
    for (const [, length, body] of pdf.matchAll(/\/Length (\d+) >>\nstream\n([^]*?)\nendstream/g)) expect(body).toHaveLength(Number(length));
  });

  it('writes Arabic titles as UTF-16 and turns the pages from the right', () => {
    const pdf = latin(writePdf([page(1, 1)], 'لوحة 😀', 'ar', date));
    const hex = /\/Title <FEFF([0-9A-F]+)>/.exec(pdf)![1];
    expect(hex.match(/.{4}/g)!.map((c) => String.fromCharCode(parseInt(c, 16))).join('')).toBe('لوحة 😀');
    expect(pdf).toContain('/Direction /R2L');
    expect(pdf).toContain('/CreationDate (D:20260102030405Z)');
  });

  it('cannot be broken by a link', () => {
    const link = { box: { x: 1, y: 2, w: 3, h: 4 }, url: 'https://example.com/a)>>(\\' };
    const pdf = latin(writePdf([page(10, 10, { links: [link] })], 'x', 'en', date));
    expect(pdf).toContain('/Rect [1 2 4 6] /A << /S /URI /URI (https://example.com/a\\)>>\\(\\\\) >>');
  });

  it('puts frames in the order people read them', () => {
    const box = (id: string, x: number, y: number) => ({ id, x, y, w: 100, h: 100 });
    const boxes = [box('low', 0, 300), box('left', 0, 10), box('right', 200, 0)];
    expect(readingOrder(boxes, 'ar').map((b) => b.id)).toEqual(['right', 'left', 'low']);
    expect(readingOrder(boxes, 'en').map((b) => b.id)).toEqual(['left', 'right', 'low']);
  });
});

describe('files that carry their board', () => {
  const evil = scene([
    shape('a', { title: { ar: EVIL, en: ']]>-->' }, link: 'javascript:alert(1)' }),
    shape('b', { x: 900, link: 'https://example.com/?a="><b>', status: 'done', badge: { status: 'done', text: { ar: EVIL, en: EVIL }, pos: 'te' } }),
    ...EVERY_TYPE.filter((e) => e.type !== 'image' && e.id !== 'a' && e.id !== 'b'),
  ], { title: EVIL, settings: { ...SETTINGS, statusNames: { done: { ar: EVIL, en: EVIL } } } });

  it('.freedraw opens as the same board', async () => {
    const file = exportFile(evil);
    expect(file.type).toBe('application/x-freedraw+json');
    expect(parseScene(JSON.parse(await file.text()))).toEqual(parseScene(evil));
  });

  it('SVG keeps the board out of the markup', async () => {
    const svg = await (await exportSvg(evil, { lang: 'ar', theme: 'light' })).text();
    expect(parseScene(JSON.parse((await boardInSvg(svg))!))).toEqual(parseScene(evil));
    expect(svg).not.toMatch(/<script|javascript:|<b>/i);
    expect(await boardInSvg('<svg/>')).toBeNull();
  });

  it('HTML has one script and nothing of the board in it', async () => {
    const html = await (await exportHtml(evil, { lang: 'ar', theme: 'light' })).text();
    // Two blocks of data and the viewer itself.
    expect(html.match(/<script/gi)).toHaveLength(3);
    expect(html.match(/<\/script/gi)).toHaveLength(3);
    expect(html.replace(/<script type="application\/json"[^]*?<\/script>/g, '')).not.toMatch(/javascript:|<b>/i);
    for (const [, json] of html.matchAll(/<script type="application\/json"[^>]*>([^]*?)<\/script>/g)) {
      expect(json).not.toContain('<');
      expect(() => JSON.parse(json)).not.toThrow();
    }
  });

  it('HTML marks lines and what they are attached to, with the same numbers in both languages', async () => {
    const [a, b, c] = [shape('a', { z: 'a1' }), shape('b', { x: 500, z: 'a2' }), shape('c', { y: 900, z: 'a3' })];
    const end = (id: string) => ({ id, fx: 0.5, fy: 0.5 });
    const lines = [{ ...line, id: 'l1', z: 'a4', start: end('a'), end: end('b') }, { ...line, id: 'l2', z: 'a5', start: null, end: end('b') }, { ...line, id: 'l3', z: 'a6', start: null, end: null }];
    const html = await (await exportHtml(scene([a, b, c, ...lines]), { lang: 'ar', theme: 'dark' })).text();
    const drawings = html.split('<g id="draw-').slice(1);
    expect(drawings).toHaveLength(2);
    for (const drawing of drawings) {
      expect([...drawing.matchAll(/data-node="(\d+)"/g)].map((m) => m[1])).toEqual(['0', '1']);
      expect([...drawing.matchAll(/data-ends="([\d ]+)"/g)].map((m) => m[1])).toEqual(['0 1', '1']);
    }
  });

  it('HTML allows that one script by its fingerprint and nothing else', async () => {
    const html = await (await exportHtml(evil, { lang: 'en', theme: 'chalk' })).text();
    const policy = /Content-Security-Policy" content="([^"]+)"/.exec(html)![1];
    const script = /<script>([^]*?)<\/script>/.exec(html)![1];
    const hash = Buffer.from(await crypto.subtle.digest('SHA-256', utf8(script))).toString('base64');
    expect(policy).toContain("default-src 'none'");
    expect(policy).toContain(`script-src 'sha256-${hash}';`);
    expect(html).not.toMatch(/(?:src|href)="(?!https:\/\/example\.com|#|data:)[^"]/);
    expect(html).toContain('<html lang="en" dir="ltr">');
  });
});

it('writes compressed data that every other program can read', async () => {
  expect(inflateSync(await deflate([utf8('abc')])).toString()).toBe('abc');
});
