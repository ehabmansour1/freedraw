import { generateNKeysBetween } from 'fractional-indexing';
import type * as PdfJs from 'pdfjs-dist';
import { toast } from '@/components/toast';
import { newId } from '@/editor/store';
import { DEFAULT_STYLE } from '@/engine/theme';
import type { Base, Bi, Box, El, FileData, Lang, Scene } from '@/engine/types';
import { counted, type Counted } from '@/site/count';
import { toBase64 } from './binary';
import { POINTS } from './pdf';
import { ImportError } from './problem';
import { canvasBlob } from './raster';

/**
 * PDF files as boards: every page is a picture in a frame of its own, ready to
 * be written on, presented and exported again.
 *
 * The reader (PDF.js) weighs almost 2 MB. It is used as it comes, as files of its
 * own that are not among the scripts of the app, so neither a visit nor the
 * service worker loads them before the first PDF. After that they are kept.
 */

const MAX_PAGES = 30;
/** Pixels of a page: small print stays readable when the page fills a large screen. */
const PIXELS = 3_600_000;
/** No side of a picture is longer than this, which phones and webp both allow. */
const MAX_LENGTH = 8_000;
/** Board units of a page. Paper up to A3 keeps its real size, plans and posters become smaller. */
const ROOM = 2_000_000;
/** What the server takes for one picture. */
const MAX_BYTES = 1024 * 1024;
/** Tried in turn until the picture is small enough: quality, then share of the size. */
const STEPS: [quality: number, scale: number][] = [[0.85, 1], [0.7, 1], [0.55, 1], [0.55, 0.7], [0.5, 0.5]];

const PAGES: Counted = { ar: ['صفحة واحدة', 'صفحتان', 'صفحات', 'صفحة'], en: ['page', 'pages'] };

const LOCKED: Bi = {
  ar: 'الملف محمي بكلمة مرور. احفظ نسخة منه بلا كلمة مرور ثم افتحها هنا.',
  en: 'The file is protected with a password. Save a copy without one and open that here.',
};
const BROKEN: Bi = { ar: 'ملف PDF هذا تالف، فلم نستطع قراءته.', en: 'This PDF file is damaged and could not be read.' };
const NO_READER: Bi = {
  ar: 'تعذّر تحميل قارئ ملفات PDF. تحقق من اتصالك ثم أعد المحاولة.',
  en: 'The reader for PDF files could not be loaded. Check your connection and try again.',
};

/* ------------------------------------------------------------------ reader */

const READER = () => new URL('pdfjs-dist/legacy/build/pdf.min.mjs', import.meta.url).href;
const WORKER = () => new URL('pdfjs-dist/legacy/build/pdf.worker.min.mjs', import.meta.url).href;

/** Only some documents need these: decoders for scanned pages, and the two fonts with symbols that no system has. */
const EXTRAS: Record<string, () => string> = {
  'jbig2.wasm': () => new URL('pdfjs-dist/wasm/jbig2.wasm', import.meta.url).href,
  'openjpeg.wasm': () => new URL('pdfjs-dist/wasm/openjpeg.wasm', import.meta.url).href,
  'FoxitSymbol.pfb': () => new URL('pdfjs-dist/standard_fonts/FoxitSymbol.pfb', import.meta.url).href,
  'FoxitDingbats.pfb': () => new URL('pdfjs-dist/standard_fonts/FoxitDingbats.pfb', import.meta.url).href,
};

/** The reader asks for its files by name, and the build gives them names of its own. */
function extras(onMissing: () => void) {
  return class {
    async fetch({ filename }: { filename: string }): Promise<Uint8Array> {
      const address = EXTRAS[filename]?.();
      if (!address) throw new Error(`${filename} is not part of the app`);
      const response = await fetch(address).catch(() => null);
      if (response?.ok) return new Uint8Array(await response.arrayBuffer());
      onMissing();
      throw new Error(`${filename} did not arrive`);
    }
  };
}

/** Browsers remember a module that failed to load, so the next try needs another address. The service worker keeps files by path alone. */
let failures = 0;

async function startReader(): Promise<{ lib: typeof PdfJs; worker: PdfJs.PDFWorker }> {
  try {
    const address = READER();
    const fresh = failures ? `${address}${address.includes('?') ? '&' : '?'}again=${failures}` : address;
    const lib = (await import(/* turbopackIgnore: true */ /* @vite-ignore */ fresh)) as typeof PdfJs;
    lib.GlobalWorkerOptions.workerSrc = WORKER();
    const worker = new lib.PDFWorker({ verbosity: lib.VerbosityLevel.ERRORS });
    await worker.promise;
    return { lib, worker };
  } catch {
    failures++;
    throw new ImportError('unsupported', NO_READER);
  }
}

/* ------------------------------------------------------------------- pages */

export interface Sheet {
  /** Counted from 1. */
  number: number;
  /** Size of the paper in points. */
  w: number;
  h: number;
  file: FileData;
}

/** The scale at which something covers this much, unless `most` is reached before. */
const scaleTo = (area: number, w: number, h: number, most: number) => Math.min(most, Math.sqrt(area / (w * h)));

function shrunk(from: HTMLCanvasElement, scale: number): HTMLCanvasElement {
  if (scale === 1) return from;
  const to = document.createElement('canvas');
  to.width = Math.max(1, Math.round(from.width * scale));
  to.height = Math.max(1, Math.round(from.height * scale));
  const ctx = to.getContext('2d');
  if (!ctx) throw new Error('no canvas');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(from, 0, 0, to.width, to.height);
  return to;
}

async function hashOf(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  // Only secure pages have crypto.subtle. Without it equal pages are stored twice, nothing worse.
  if (!crypto.subtle) return newId();
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** The smaller of webp and jpeg. Browsers that cannot write webp answer with a png, often the smallest for plain text. */
async function pictureOf(canvas: HTMLCanvasElement): Promise<FileData> {
  for (const [quality, scale] of STEPS) {
    const sheet = shrunk(canvas, scale);
    const made = await Promise.all(['image/webp', 'image/jpeg'].map((type) => canvasBlob(sheet, type, quality)));
    const [w, h] = [sheet.width, sheet.height];
    // Phones keep the memory of a canvas until it is emptied.
    if (sheet !== canvas) sheet.width = sheet.height = 0;
    const [best] = made.filter((blob) => blob.size <= MAX_BYTES).sort((a, b) => a.size - b.size);
    if (!best) continue;
    const bytes = new Uint8Array(await best.arrayBuffer());
    return { id: await hashOf(bytes), mime: best.type as FileData['mime'], dataUrl: `data:${best.type};base64,${toBase64(bytes)}`, w, h };
  }
  throw new Error('page too large');
}

async function sheetOf(doc: PdfJs.PDFDocumentProxy, number: number): Promise<Sheet> {
  const page = await doc.getPage(number);
  const { width: w, height: h } = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: scaleTo(PIXELS, w, h, MAX_LENGTH / Math.max(w, h)) });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(viewport.width));
  canvas.height = Math.max(1, Math.round(viewport.height));
  try {
    // As it would be printed. This also goes on while the tab is hidden, which drawing for the screen does not.
    await page.render({ canvas, viewport, intent: 'print' }).promise;
    return { number, w, h, file: await pictureOf(canvas) };
  } finally {
    page.cleanup();
    canvas.width = canvas.height = 0;
  }
}

/* ------------------------------------------------------------------- board */

/** Paper of the frame around a page: above it for its name, and on the other sides. */
const HEAD = 56;
const SIDE = 32;
const GAP = 64;

/** Puts pages into frames, one below the other. Everything is locked, so writing on a page never moves it. */
export function boardOfSheets(sheets: Sheet[], title: string, lang: Lang = 'ar'): Scene {
  const z = generateNKeysBetween(null, null, sheets.length * 2);
  let y = 0;
  const elements = sheets.flatMap(({ number, w, h, file }, i): El[] => {
    const k = scaleTo(ROOM, w, h, 1 / POINTS);
    const page: Box = { x: (-w * k) / 2, y: y + HEAD, w: w * k, h: h * k };
    const outside: Box = { x: page.x - SIDE, y, w: page.w + SIDE * 2, h: HEAD + page.h + SIDE };
    y += outside.h + GAP;
    const name: Bi = { ar: `صفحة ${number}`, en: `Page ${number}` };
    const base = (id: string, box: Box): Omit<Base, 'frame' | 'z'> => ({
      ...DEFAULT_STYLE, ...box, id, angle: 0, seed: number, groups: [], locked: true, link: null, version: 1, nonce: 0, updated: 0, deleted: false,
    });
    const frame = `page-${number}`;
    return [
      { ...base(frame, outside), type: 'frame', title: name, frame: null, z: z[i * 2] },
      { ...base(`picture-${number}`, page), type: 'image', fileId: file.id, alt: name, frame, z: z[i * 2 + 1] },
    ];
  });
  return {
    format: 'freedraw', v: 1, title, settings: { baseLang: lang, paper: 'dots', statusNames: {} }, elements,
    files: Object.fromEntries(sheets.map(({ file }) => [file.id, file])),
  };
}

/** Says which pages are not on the board, and why. */
export function leftOut(name: string, total: number, opened: number, lang: Lang): string {
  const n = total - opened;
  // Isolated, so that a Latin file name does not turn the sentence around.
  const file = `\u2068${name}\u2069`;
  const long = total > MAX_PAGES;
  return lang === 'ar'
    ? `بقيت ${counted(n, 'ar', PAGES)} من الملف «${file}» خارج اللوحة. ${long ? `نفتح أول ${MAX_PAGES} صفحة من كل ملف.` : 'لم نستطع قراءتها.'}`
    : `${counted(n, 'en', PAGES)} of “${file}” left out. ${long ? `We open the first ${MAX_PAGES} pages of a file.` : 'We could not read them.'}`;
}

/** Makes a board of a PDF file, or rejects with an ImportError that says what is wrong with it. */
export async function boardFromPdf(bytes: Uint8Array<ArrayBuffer>, name: string): Promise<Scene> {
  const { lib, worker } = await startReader();
  let missing = false;
  const task = lib.getDocument({
    data: bytes, worker, verbosity: lib.VerbosityLevel.ERRORS, useWorkerFetch: false, BinaryDataFactory: extras(() => (missing = true)),
  });
  try {
    const doc = await task.promise;
    const sheets: Sheet[] = [];
    // One after the other, because every page needs a large canvas for a moment.
    for (let number = 1; number <= Math.min(MAX_PAGES, doc.numPages); number++) {
      try {
        sheets.push(await sheetOf(doc, number));
      } catch {
        // One damaged page must not cost the others. The message below counts it.
      }
    }
    // The reader leaves out what it cannot decode without a word, and a scanned page would be empty.
    if (missing) throw new ImportError('unsupported', NO_READER);
    if (!sheets.length) throw new Error('no pages');
    const lang = document.documentElement.lang === 'en' ? 'en' : 'ar';
    if (sheets.length < doc.numPages) toast(leftOut(name, doc.numPages, sheets.length, lang), { ms: 12_000 });
    return boardOfSheets(sheets, name.replace(/\.pdf$/i, ''), lang);
  } catch (error) {
    if (error instanceof ImportError) throw error;
    throw new ImportError('unsupported', error instanceof Error && error.name === 'PasswordException' ? LOCKED : BROKEN);
  } finally {
    // Not awaited: whatever the reader still has to tidy up does not concern the board.
    void task.destroy().catch(() => {}).finally(() => worker.destroy());
  }
}
