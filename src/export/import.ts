import { readPicture, type Picture } from '@/editor/clipboard/images';
import { measureEl } from '@/engine/render';
import { loadFonts } from '@/engine/text';
import { DEFAULT_STYLE } from '@/engine/theme';
import type { El, FileData, ImageEl, Scene, TextEl } from '@/engine/types';
import { fromBase64, fromUtf8, inflate } from './binary';
import { fromExcalidraw, isExcalidraw } from './excalidraw';
import { boardInHtml } from './html';
import { boardFromPdf } from './open-pdf';
import { boardInPng, isPng, MAX_UNPACKED, pngChunks } from './png';
import { ImportError } from './problem';
import { boardInSvg } from './svg';
import { parseScene } from './validate';

/** Opens whatever somebody drops on the app. The content decides what a file is, never its name. */

const MAX_FILE = 200 * 1024 * 1024;
/** Pictures of a board larger than this are made smaller, or the server would refuse them. Base64 adds a third. */
const MAX_DATA_URL = 1024 * 1024 * 1.37;
/** Longest side a picture gets on the board, in world units. */
const MAX_PICTURE = 900;

const toBlob = async (dataUrl: string) => (await fetch(dataUrl)).blob();

/** Reads pictures one by one: several large photos at once are too much for a phone. */
async function pictures(entries: [key: string, dataUrl: string][]): Promise<Map<string, FileData>> {
  const out = new Map<string, FileData>();
  for (const [key, dataUrl] of entries) {
    if (!dataUrl.startsWith('data:image/')) continue;
    try {
      out.set(key, (await readPicture(await toBlob(dataUrl))).file);
    } catch {
      // A damaged picture leaves its place empty; the rest of the board is still worth opening.
    }
  }
  return out;
}

async function lighter(scene: Scene): Promise<Scene> {
  const heavy = Object.values(scene.files).filter((f) => f.dataUrl.length > MAX_DATA_URL);
  if (!heavy.length) return scene;
  const small = await pictures(heavy.map((f) => [f.id, f.dataUrl]));
  const files = Object.fromEntries(Object.entries(scene.files).map(([id, f]) => [small.get(id)?.id ?? id, small.get(id) ?? f]));
  return { ...scene, files, elements: scene.elements.map((e) => (e.type === 'image' ? { ...e, fileId: small.get(e.fileId)?.id ?? e.fileId } : e)) };
}

/** Our fonts are wider or narrower than theirs, so boxes that follow their text are measured again. */
function resized(el: El): El {
  if (el.type !== 'text' || !el.autoWidth) return el;
  const { w, h } = measureEl(el, el.text.ar ? 'ar' : 'en');
  const rtl = !!el.text.ar;
  const right = el.align === 'center' ? 0.5 : (el.align === 'start') === rtl ? 1 : 0;
  return { ...el, x: el.x + (el.w - w) * right, w, h } satisfies TextEl;
}

async function fromTheirs(data: Record<string, unknown> & { elements: unknown[] }): Promise<Scene | null> {
  const raw = typeof data.files === 'object' && data.files ? Object.entries(data.files as Record<string, { dataURL?: unknown }>) : [];
  const files = await pictures(raw.flatMap(([id, f]) => (typeof f?.dataURL === 'string' ? [[id, f.dataURL] as [string, string]] : [])));
  await loadFonts();
  const scene = fromExcalidraw(data, Object.fromEntries(files));
  return scene && { ...scene, elements: scene.elements.map(resized) };
}

async function board(data: unknown): Promise<Scene> {
  if (typeof data === 'object' && data && 'format' in data && data.format === 'freedraw' && 'v' in data && typeof data.v === 'number' && data.v > 1) {
    throw new ImportError('newer');
  }
  const scene = isExcalidraw(data) ? await fromTheirs(data) : parseScene(data);
  if (!scene) throw new ImportError('unsupported');
  if (!scene.elements.length) throw new ImportError('empty');
  return lighter(scene);
}

function parsed(json: string): unknown {
  try {
    return JSON.parse(json);
  } catch {
    throw new ImportError('unsupported');
  }
}

/** Excalidraw packs its boards into pictures too: JSON around compressed JSON. */
async function unpackTheirs(json: string): Promise<unknown> {
  const outer = parsed(json) as { encoded?: unknown; compressed?: unknown } | null;
  if (typeof outer?.encoded !== 'string') return outer;
  const bytes = Uint8Array.from(outer.encoded, (c) => c.charCodeAt(0));
  return parsed(fromUtf8(outer.compressed ? await inflate(bytes, MAX_UNPACKED) : bytes));
}

async function insidePng(bytes: Uint8Array): Promise<unknown> {
  const own = await boardInPng(bytes);
  if (own) return parsed(own);
  const mark = 'application/vnd.excalidraw+json\0';
  const theirs = pngChunks(bytes).find((c) => c.type === 'tEXt' && fromUtf8(c.data.subarray(0, mark.length)) === mark);
  return theirs ? unpackTheirs(Array.from(theirs.data.subarray(mark.length), (b) => String.fromCharCode(b)).join('')) : null;
}

async function insideMarkup(source: string): Promise<unknown> {
  const own = await boardInSvg(source);
  if (own) return parsed(own);
  const theirs = /<!-- payload-start -->\s*([A-Za-z0-9+/=\s]+?)\s*<!-- payload-end -->/.exec(source);
  if (theirs && source.includes('application/vnd.excalidraw+json')) return unpackTheirs(fromUtf8(fromBase64(theirs[1])));
  return /^\s*(?:<!doctype html|<html)/i.test(source) ? boardInHtml(source) : null;
}

/** A picture as a board with one element. */
async function fromPicture(file: File): Promise<Scene> {
  let picture: Picture;
  try {
    picture = await readPicture(file);
  } catch {
    throw new ImportError('unsupported');
  }
  const { w, h } = picture;
  const k = Math.min(1, MAX_PICTURE / Math.max(w, h));
  const title = file.name.replace(/\.[^.]*$/, '');
  const el: ImageEl = {
    ...DEFAULT_STYLE, type: 'image', id: 'picture', fileId: picture.file.id, alt: { ar: '', en: '' }, x: 0, y: 0, w: w * k, h: h * k, angle: 0, seed: 1, groups: [], frame: null,
    locked: false, link: null, z: 'a0', version: 1, nonce: 0, updated: 0, deleted: false,
  };
  return { format: 'freedraw', v: 1, title, settings: { baseLang: 'ar', paper: 'dots', statusNames: {} }, elements: [el], files: { [picture.file.id]: picture.file } };
}

/**
 * Makes a board of a file: .freedraw and .json, our own PNG, SVG and HTML
 * exports, Excalidraw files and pictures, any picture, or the pages of a PDF.
 * Rejects with an ImportError. The board gets the name of the file when it has none.
 */
export async function importAny(file: File | Blob): Promise<Scene> {
  if (file.size > MAX_FILE) throw new ImportError('too_large');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const start = fromUtf8(bytes.subarray(0, 1024)).trimStart();
  // Files from a disk or a link often come without a type, and vector pictures are only recognised by it.
  const type = start.startsWith('<') ? 'image/svg+xml' : file.type;
  const named = new File([file], file instanceof File ? file.name : '', { type });
  // Some programs put a few bytes of their own before the mark.
  if (!isPng(bytes) && !/^[{<]/.test(start) && start.includes('%PDF-')) return boardFromPdf(bytes, named.name);
  let data: unknown = null;
  try {
    if (isPng(bytes)) data = await insidePng(bytes);
    else if (start.startsWith('{')) data = parsed(fromUtf8(bytes));
    else if (start.startsWith('<')) data = await insideMarkup(fromUtf8(bytes));
  } catch {
    // Damaged data inside a picture: the picture itself may still be fine.
    if (start.startsWith('{')) throw new ImportError('unsupported');
  }
  const scene = data ? await board(data) : await fromPicture(named);
  return scene.title ? scene : { ...scene, title: named.name.replace(/(?:\.(?:freedraw|excalidraw|json|png|svg|html))+$/i, '') };
}
