import { elBox, growBox, boxHit } from '@/engine/geometry';
import { loadFonts } from '@/engine/text';
import type { Box, El, FrameEl, Lang, Scene } from '@/engine/types';
import { concat, utf8 } from './binary';
import type { PdfOptions } from './options';
import { canvasBlob, Raster } from './raster';
import { parseLink } from './validate';
import { loadImages, subset, titleIn, viewOf, type View } from './view';

/**
 * PDF, written by hand: one picture per page at twice the size of the board, so
 * Arabic looks the same in every reader, with real links on top.
 */

/** One board unit is a CSS pixel, 96 to the inch; PDF counts 72. */
export const POINTS = 0.75;
/** Longest side the format allows. */
const MAX_PAGE = 14_400;
const FRAME_MARGIN = 16;

export interface PdfPage {
  /** Size in points. */
  w: number;
  h: number;
  image: { w: number; h: number; filter: 'DCTDecode' | 'FlateDecode'; data: Uint8Array };
  /** In points, from the bottom-left corner of the page. */
  links: { box: Box; url: string }[];
}

/** PDF text string: UTF-16 with a byte order mark, in hexadecimal. */
const textString = (s: string) => `<FEFF${Array.from({ length: s.length }, (_, i) => s.charCodeAt(i).toString(16).padStart(4, '0')).join('').toUpperCase()}>`;
const literal = (s: string) => `(${s.replace(/[\\()]/g, '\\$&')})`;
const n = (v: number) => String(Math.round(v * 100) / 100);

/** Puts pages together into a file. */
export function writePdf(pages: PdfPage[], title: string, lang: Lang, date = new Date()): Uint8Array<ArrayBuffer> {
  const parts: Uint8Array[] = [];
  const offsets: number[] = [];
  let size = 0;
  const put = (part: string | Uint8Array) => {
    const bytes = typeof part === 'string' ? utf8(part) : part;
    parts.push(bytes);
    size += bytes.length;
  };
  /** Objects are numbered in the order they are written; the numbers below rely on it. */
  const object = (dict: string, stream?: Uint8Array) => {
    offsets.push(size);
    put(`${offsets.length} 0 obj\n${stream ? dict.replace(/>>$/, `/Length ${stream.length} >>`) : dict}\n`);
    if (stream) {
      put('stream\n');
      put(stream);
      put('\nendstream\n');
    }
    put('endobj\n');
  };

  // The four bytes tell programs that move files around that this is not text.
  put('%PDF-1.5\n%');
  put(new Uint8Array([0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));
  const first = 4;
  const pageRef = (i: number) => `${first + i * 3} 0 R`;
  const direction = lang === 'ar' ? '/R2L' : '/L2R';
  object(`<< /Type /Catalog /Pages 2 0 R /Lang (${lang}) /ViewerPreferences << /DisplayDocTitle true /Direction ${direction} >> >>`);
  object(`<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => pageRef(i)).join(' ')}] >>`);
  const stamp = `D:${date.toISOString().replace(/[-:T]/g, '').slice(0, 14)}Z`;
  object(`<< /Title ${textString(title)} /Creator (freedraw) /Producer (freedraw) /CreationDate (${stamp}) >>`);
  pages.forEach((page, i) => {
    const at = first + i * 3;
    const links = page.links.map(({ box, url }) =>
      `<< /Type /Annot /Subtype /Link /Border [0 0 0] /Rect [${[box.x, box.y, box.x + box.w, box.y + box.h].map(n).join(' ')}] /A << /S /URI /URI ${literal(url)} >> >>`);
    object(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${n(page.w)} ${n(page.h)}] /Resources << /XObject << /Board ${at + 2} 0 R >> >> /Contents ${at + 1} 0 R` +
      `${links.length ? ` /Annots [${links.join(' ')}]` : ''} >>`,
    );
    object('<< >>', utf8(`q ${n(page.w)} 0 0 ${n(page.h)} 0 0 cm /Board Do Q`));
    const { image } = page;
    // Flate pictures use the scanline format of PNG, which the reader has to undo.
    const undo = image.filter === 'FlateDecode' ? ` /DecodeParms << /Predictor 15 /Colors 3 /BitsPerComponent 8 /Columns ${image.w} >>` : '';
    object(
      `<< /Type /XObject /Subtype /Image /Width ${image.w} /Height ${image.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /${image.filter}${undo} >>`,
      image.data,
    );
  });
  const xref = size;
  put(`xref\n0 ${offsets.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`);
  put(`trailer\n<< /Size ${offsets.length + 1} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return concat(parts);
}

/** Top to bottom, and from the side where reading starts; frames that stand side by side are one row. */
export function readingOrder<T extends Box>(boxes: T[], lang: Lang): T[] {
  const rows: T[][] = [];
  for (const b of [...boxes].sort((p, q) => p.y - q.y)) {
    const row = rows.at(-1);
    if (row && b.y < row[0].y + row[0].h / 2) row.push(b);
    else rows.push([b]);
  }
  return rows.flatMap((row) => row.sort((p, q) => (lang === 'ar' ? q.x + q.w - p.x - p.w : p.x - q.x)));
}

/** The view cut down to one frame: neighbours that merely come close stay out. */
function frameView(view: View, frame: FrameEl): View {
  const box = growBox(elBox(frame), FRAME_MARGIN);
  const byId = new Map(view.els.map((e) => [e.id, e]));
  const home = (el: El): boolean => {
    for (let e: El | undefined = el, hops = 0; e && hops < 20; e = e.frame ? byId.get(e.frame) : undefined, hops++) if (e.id === frame.id) return true;
    return false;
  };
  const els = view.els.filter((e) => home(e) || (!e.frame && e.type !== 'frame' && boxHit(elBox(frame), elBox(e, view.ctx.resolve))));
  return { ...view, els, box };
}

async function page(view: View, scene: Scene, images: Awaited<ReturnType<typeof loadImages>>, scale?: number): Promise<PdfPage> {
  const raster = new Raster(view, images, scale);
  try {
    const { box } = view;
    const k = Math.min(POINTS, MAX_PAGE / Math.max(box.w, box.h));
    // Photographs are far smaller as JPEG; drawings are sharper, and usually smaller, without it.
    const photo = view.els.some((e) => e.type === 'image' && scene.files[e.fileId]) ? raster.whole() : null;
    const data = photo
      ? new Uint8Array(await (await canvasBlob(photo, 'image/jpeg', 0.92)).arrayBuffer())
      : await raster.scanlines(false);
    const links = view.els.flatMap((e) => {
      const url = parseLink(e.link);
      const b = elBox(e, view.ctx.resolve);
      return url && boxHit(box, b) ? [{ url: new URL(url).href, box: { x: (b.x - box.x) * k, y: (box.y + box.h - b.y - b.h) * k, w: b.w * k, h: b.h * k } }] : [];
    });
    return { w: box.w * k, h: box.h * k, image: { w: raster.w, h: raster.h, filter: photo ? 'DCTDecode' : 'FlateDecode', data }, links };
  } finally {
    raster.free();
  }
}

export async function exportPdf(scene: Scene, o: PdfOptions): Promise<Blob> {
  const part = subset(scene, o.ids);
  const [images] = await Promise.all([loadImages(part), loadFonts()]);
  // A page is always paper: transparent parts would turn out black or white depending on the reader.
  const whole = viewOf(part, { ...o, paper: o.paper === null ? 'plain' : o.paper });
  const frames = o.pages === 'frames' ? readingOrder(whole.els.filter((e) => e.type === 'frame'), o.lang) : [];
  const views = frames.length ? frames.map((f) => frameView(whole, f)) : [whole];
  const pages: PdfPage[] = [];
  // One after the other, because every page needs a large canvas for a moment.
  for (const view of views) pages.push(await page(view, part, images, o.scale));
  return new Blob([writePdf(pages, titleIn(part, o.lang), o.lang)], { type: 'application/pdf' });
}
