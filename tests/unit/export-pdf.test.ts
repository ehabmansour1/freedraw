import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { elBox } from '@/engine/geometry';
import type { FileData } from '@/engine/types';
import { importAny } from '@/export/import';
import { boardOfSheets, leftOut, type Sheet } from '@/export/open-pdf';
import { readingOrder } from '@/export/pdf';
import type { ImportError } from '@/export/problem';
import { parseScene } from '@/export/validate';
import { elementSchema } from '@/server/validate';

/* What a browser is needed for is in tests/e2e/files.spec.ts. */

const A4 = { w: 595, h: 842 };
const picture = (id: string): FileData => ({ id, mime: 'image/webp', dataUrl: 'data:image/webp;base64,AAAA', w: 1595, h: 2257 });
const sheet = (number: number, size = A4): Sheet => ({ number, ...size, file: picture(`hash${number}`) });

describe('pages of a PDF on a board', () => {
  const scene = boardOfSheets([sheet(1), sheet(2, { w: 842, h: 595 }), sheet(4)], 'ورقة عمل');
  const frames = scene.elements.filter((e) => e.type === 'frame');
  const pages = scene.elements.filter((e) => e.type === 'image');

  it('gives every page a locked picture in a locked frame with its number', () => {
    expect(frames.map((f) => [f.title.ar, f.title.en])).toEqual([['صفحة 1', 'Page 1'], ['صفحة 2', 'Page 2'], ['صفحة 4', 'Page 4']]);
    expect(scene.elements.every((e) => e.locked)).toBe(true);
    pages.forEach((page, i) => {
      expect(page.frame).toBe(frames[i].id);
      expect(page.z > frames[i].z).toBe(true);
      const [inner, outer] = [elBox(page), elBox(frames[i])];
      expect([inner.x > outer.x, inner.x + inner.w < outer.x + outer.w, inner.y > outer.y, inner.y + inner.h < outer.y + outer.h]).toEqual([true, true, true, true]);
    });
  });

  it('puts them below each other in reading order, in both languages', () => {
    frames.slice(1).forEach((f, i) => expect(f.y).toBeGreaterThan(frames[i].y + frames[i].h));
    for (const lang of ['ar', 'en'] as const) expect(readingOrder([...frames].reverse(), lang)).toEqual(frames);
    // The same middle, so the mirrored board looks the same.
    expect(frames.map((f) => f.x + f.w / 2)).toEqual([0, 0, 0]);
  });

  it('keeps paper at its real size and makes posters smaller without bending them', () => {
    expect([pages[0].w, pages[0].h].map(Math.round)).toEqual([793, 1123]);
    const [, poster] = boardOfSheets([sheet(1, { w: 2384, h: 3370 })], '').elements;
    expect(poster.w * poster.h).toBeLessThanOrEqual(2_000_001);
    expect(poster.w / poster.h).toBeCloseTo(2384 / 3370);
  });

  it('is a board that every part of the app accepts', () => {
    expect(parseScene(scene)).toEqual(scene);
    for (const el of scene.elements) expect(elementSchema.safeParse(el).error?.issues ?? []).toEqual([]);
  });
});

describe('words about a PDF', () => {
  it('say how many pages stayed outside, and why', () => {
    expect(leftOut('كتاب.pdf', 45, 30, 'ar')).toBe('بقيت 15 صفحة من الملف «\u2068كتاب.pdf\u2069» خارج اللوحة. نفتح أول 30 صفحة من كل ملف.');
    expect(leftOut('a.pdf', 32, 30, 'ar')).toMatch(/^بقيت صفحتان من/);
    expect(leftOut('a.pdf', 31, 30, 'en')).toBe('1 page of “\u2068a.pdf\u2069” left out. We open the first 30 pages of a file.');
    expect(leftOut('a.pdf', 7, 5, 'en')).toBe('2 pages of “\u2068a.pdf\u2069” left out. We could not read them.');
  });

  it('are given for every file with the mark of a PDF, whatever its name', async () => {
    // There is no browser here to load the reader, and that is said instead of "unknown file".
    for (const start of ['%PDF-1.7', '\r\n%PDF-2.0']) {
      const error = (await importAny(new File([start], 'x.bin')).catch((e) => e)) as ImportError;
      expect(error.detail?.ar).toContain('PDF');
      expect(error.detail?.en).toContain('PDF');
    }
  });
});

it('stays out of the first download of the service worker', () => {
  const source = readFileSync('public/sw.js', 'utf8');
  const filesIn = new Function(`${/function filesIn[^]*?\n}/.exec(source)![0]}\nreturn filesIn`)() as (text: string) => Set<string>;
  const script = (name: string) => `x="/_next/static/media/${name}",y="static/chunks/later.js"`;
  for (const name of ['pdf.min.1a2b.mjs', 'pdf.worker.min.1a2b.mjs', 'jbig2.1a2b.wasm', 'FoxitSymbol.1a2b.pfb']) {
    expect([...filesIn(script(name))]).toEqual(['/_next/static/chunks/later.js']);
  }
  // Vercel puts the files one folder deeper.
  const deeper = 'x="/_next/static/immutable/media/a.woff2",y="static/immutable/chunks/later.js"';
  expect([...filesIn(deeper)]).toEqual(['/_next/static/immutable/media/a.woff2', '/_next/static/immutable/chunks/later.js']);
  // Loaded by address, not bundled: a part of the app would be among those later files.
  const code = readFileSync('src/export/open-pdf.ts', 'utf8');
  expect(code.match(/import [^;]*'pdfjs-dist[^;]*;/g)).toEqual(["import type * as PdfJs from 'pdfjs-dist';"]);
});
