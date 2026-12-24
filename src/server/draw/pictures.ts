import { createHash } from 'node:crypto';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { and, eq, inArray, sql } from 'drizzle-orm';
import type { FileData, Scene } from '@/engine/types';
import { getDb } from '../db';
import { file } from '../schema';
import { sniffImage } from '../validate';
import { checkedSize } from './size';

/** The pictures of a board, for drawing it on the server, and new ones for it. */

const MB = 1024 * 1024;

/** The same limits as in the browser, see editor/clipboard/images.ts. */
const MAX_SIDE = 1600;
const MAX_BYTES = MB;
const STEPS: [quality: number, scale: number][] = [[0.86, 1], [0.72, 1], [0.6, 0.85], [0.5, 0.7], [0.45, 0.5], [0.4, 0.35]];

/** More than this would not fit in the memory next to the drawing itself. */
export const MANY_BYTES = 80 * MB;

/** The board with its stored pictures. Those that do not fit in `most` bytes stay grey boxes. */
export async function withPictures(boardId: string, scene: Scene, most = MANY_BYTES): Promise<Scene> {
  const missing = [...new Set(scene.elements.flatMap((el) => (el.type === 'image' && !scene.files[el.fileId] ? [el.fileId] : [])))];
  if (!missing.length) return scene;
  const db = await getDb();
  const of = and(eq(file.drawingId, boardId), inArray(file.id, missing));
  const sizes = await db.select({ id: file.id, bytes: sql<number>`length(${file.data})` }).from(file).where(of);
  let left = most;
  const wanted = sizes.filter(({ bytes }) => (left -= bytes) >= 0).map(({ id }) => id);
  if (!wanted.length) return scene;
  const rows = await db
    .select({ id: file.id, mime: file.mime, data: file.data })
    .from(file)
    .where(and(eq(file.drawingId, boardId), inArray(file.id, wanted)));
  const files = { ...scene.files };
  for (const { id, mime, data } of rows) {
    const size = checkedSize(data);
    if (size) files[id] = { id, mime: mime as FileData['mime'], dataUrl: `data:${mime};base64,${data.toString('base64')}`, ...size };
  }
  return { ...scene, files };
}

export interface NewPicture {
  id: string;
  bytes: Buffer;
  file: FileData;
}

/**
 * Turns the bytes of a picture into one that can be stored, or returns null. It
 * is always redrawn, so it is small and free of hidden data, such as the place
 * where a photo was taken.
 */
export async function readPicture(bytes: Uint8Array): Promise<NewPicture | null> {
  if (!sniffImage(bytes) || !checkedSize(bytes)) return null;
  const image = await loadImage(Buffer.from(bytes)).catch(() => null);
  if (!image?.width || !image.height) return null;
  const fit = Math.min(1, MAX_SIDE / Math.max(image.width, image.height));
  for (const [quality, scale] of STEPS) {
    const w = Math.max(1, Math.round(image.width * fit * scale));
    const h = Math.max(1, Math.round(image.height * fit * scale));
    const canvas = createCanvas(w, h);
    const context = canvas.getContext('2d');
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, 0, 0, w, h);
    const out = await canvas.encode('webp', Math.round(quality * 100));
    if (out.byteLength > MAX_BYTES) continue;
    const id = createHash('sha256').update(out).digest('hex');
    return { id, bytes: out, file: { id, mime: 'image/webp', dataUrl: `data:image/webp;base64,${out.toString('base64')}`, w, h } };
  }
  return null;
}
