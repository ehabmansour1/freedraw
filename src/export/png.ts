import { loadFonts } from '@/engine/text';
import type { Scene } from '@/engine/types';
import { concat, deflate, fromUtf8, inflate, readU32, u32, utf8 } from './binary';
import type { ExportOptions } from './options';
import { canvasBlob, Raster } from './raster';
import { loadImages, subset, viewOf } from './view';

/** PNG pictures that carry their board, so they can be opened and edited again. */

const SIGNATURE = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const KEYWORD = 'freedraw';
/** A board of 5,000 elements and all its pictures stays far below this. */
export const MAX_UNPACKED = 300 * 1024 * 1024;

const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});

function crc32(b: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const body = concat([utf8(type), data]);
  return concat([u32(data.length), body, u32(crc32(body))]);
}

interface Chunk {
  type: string;
  data: Uint8Array;
  /** Where the chunk begins in the file. */
  at: number;
}

export const isPng = (b: Uint8Array) => SIGNATURE.every((v, i) => b[i] === v);

export function pngChunks(png: Uint8Array): Chunk[] {
  const out: Chunk[] = [];
  if (!isPng(png)) return out;
  for (let at = 8; at + 12 <= png.length; ) {
    const length = readU32(png, at);
    if (at + 12 + length > png.length) break;
    out.push({ type: fromUtf8(png.subarray(at + 4, at + 8)), data: png.subarray(at + 8, at + 8 + length), at });
    at += 12 + length;
  }
  return out;
}

/** International text chunk, compressed: keyword 0, compressed 1, method 0, language 0, translated keyword 0, text. */
const textChunk = async (s: string) => chunk('iTXt', concat([utf8(KEYWORD), new Uint8Array([0, 1, 0, 0, 0]), await deflate([utf8(s)])]));

/** Pixels per metre, so that documents show the picture at the size it has on the board. */
function density(scale: number): Uint8Array {
  const v = u32(Math.round((96 * scale) / 0.0254));
  return chunk('pHYs', concat([v, v, new Uint8Array([1])]));
}

/** Puts extra chunks right after the header. */
export function withChunks(png: Uint8Array, extra: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const after = pngChunks(png)[1]?.at ?? png.length;
  return concat([png.subarray(0, after), ...extra, png.subarray(after)]);
}

/** Text of the board inside a picture, or null when there is none. */
export async function boardInPng(png: Uint8Array): Promise<string | null> {
  const mark = `${KEYWORD}\0`;
  const found = pngChunks(png).find((c) => c.type === 'iTXt' && fromUtf8(c.data.subarray(0, mark.length)) === mark);
  if (!found) return null;
  const packed = found.data[mark.length] === 1;
  // Language and translated keyword are empty in our own files, but may hold something after an editor touched them.
  let at = mark.length + 2;
  for (let zeros = 0; zeros < 2 && at < found.data.length; at++) if (!found.data[at]) zeros++;
  const body = new Uint8Array(found.data.subarray(at));
  return fromUtf8(packed ? await inflate(body, MAX_UNPACKED) : body);
}

/** The picture alone, without a board in it. */
async function picture(raster: Raster, opaque: boolean): Promise<Uint8Array> {
  const canvas = raster.whole();
  if (canvas) return new Uint8Array(await (await canvasBlob(canvas, 'image/png')).arrayBuffer());
  const pixels = await raster.scanlines(!opaque);
  const header = concat([u32(raster.w), u32(raster.h), new Uint8Array([8, opaque ? 2 : 6, 0, 0, 0])]);
  return concat([SIGNATURE, chunk('IHDR', header), chunk('IDAT', pixels), chunk('IEND', new Uint8Array())]);
}

export async function exportPng(scene: Scene, o: ExportOptions): Promise<Blob> {
  const part = subset(scene, o.ids);
  const [images] = await Promise.all([loadImages(part), loadFonts()]);
  const view = viewOf(part, o);
  const raster = new Raster(view, images, o.scale);
  try {
    const png = await picture(raster, view.paper !== null);
    return new Blob([withChunks(png, [density(raster.scale), await textChunk(JSON.stringify(part))])], { type: 'image/png' });
  } finally {
    raster.free();
  }
}
