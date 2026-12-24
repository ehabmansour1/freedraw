import { paintScene } from '@/engine/canvas';
import { loadFonts, rareFontsIn } from '@/engine/text';
import type { Box, Lang, Scene } from '@/engine/types';
import { canvasBlob } from '@/export/raster';
import { loadImages, subset, viewOf } from '@/export/view';
import { api, type Refusal } from './api';
import { getThumb, putThumb } from './idb';
import { boardPath, type Address } from './pictures';
import type { StoredBoard } from './slice';
import type { DrawingMeta } from './types';

/**
 * Small picture of a board for the list and for link previews. Previews want
 * 1200 by 630, so it has that shape. Always on light paper and in the language
 * the board was written in, because everybody sees the same one.
 */
const W = 960;
const H = 504;
const SHAPE = W / H;
/** A board much longer than the picture shows its beginning instead of a thin strip. */
const LONGEST = 2.4;
/** One shape alone is not blown up to fill everything. */
const SMALLEST = 640;
/** The server takes 256 KB. */
const MAX_BYTES = 250 * 1024;

/** The part of a board that its picture shows. */
export function thumbBox(content: Box, lang: Lang): Box {
  const shape = content.w / content.h;
  const tall = shape < SHAPE / LONGEST;
  const wide = shape > SHAPE * LONGEST;
  const w = Math.max(SMALLEST, tall ? content.w * 1.1 : wide ? content.h * SHAPE * 1.1 : Math.max(content.w, content.h * SHAPE));
  const h = w / SHAPE;
  const middle = content.x + content.w / 2 - w / 2;
  const start = lang === 'ar' ? content.x + content.w - w : content.x;
  return { x: wide && w < content.w ? start : middle, y: tall && h < content.h ? content.y : content.y + content.h / 2 - h / 2, w, h };
}

export async function drawThumb(scene: Scene): Promise<Blob | null> {
  const part = subset(scene);
  if (!part.elements.length) return null;
  const [images] = await Promise.all([loadImages(part), loadFonts(rareFontsIn(part.elements))]);
  const lang = scene.settings.baseLang;
  const { els, ctx, box, paper } = viewOf(part, { lang, theme: 'light', scale: 1 });
  const view = thumbBox(box, lang);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const target = canvas.getContext('2d');
  if (!target) return null;
  paintScene(target, { els, camera: { x: view.x, y: view.y, z: W / view.w }, viewport: { w: W, h: H }, dpr: 1, rctx: ctx, paper, images });
  try {
    for (const quality of [0.82, 0.5]) {
      let blob = await canvasBlob(canvas, 'image/webp', quality);
      // Safari cannot write webp and answers with a large PNG instead.
      if (blob.type !== 'image/webp') blob = await canvasBlob(canvas, 'image/jpeg', quality);
      if (blob.size <= MAX_BYTES) return blob;
    }
    return null;
  } finally {
    // Phones keep the memory of a canvas until it is emptied.
    canvas.width = canvas.height = 0;
  }
}

/** Draws the picture and keeps it on this device until sendThumb() takes it to the server. */
export async function storeThumb(key: string, scene: Scene): Promise<void> {
  const at = Date.now();
  const blob = await drawThumb(scene);
  if (blob) await putThumb(key, { mime: blob.type, bytes: await blob.arrayBuffer(), rev: null, at });
}

/** A page that is closed right after a stroke has no time to draw the picture of its board, or to send it. */
export async function thumbState({ key, count, updatedAt, thumbRev }: StoredBoard): Promise<'late' | 'unsent' | 'ok'> {
  if (!count) return 'ok';
  const thumb = await getThumb(key);
  if (thumb ? thumb.at < updatedAt : !thumbRev) return 'late';
  return thumb?.rev === null ? 'unsent' : 'ok';
}

/** Returns the new picture number, a refusal, or null when there was nothing to send. */
export async function sendThumb(key: string, at: Address): Promise<number | Refusal | null> {
  const thumb = await getThumb(key);
  if (!thumb || thumb.rev !== null) return null;
  const answer = await api<Pick<DrawingMeta, 'thumbRev'>>('PUT', `${boardPath(at)}/thumb`, { bytes: new Uint8Array(thumb.bytes), token: at.token });
  if (!answer.ok) return answer;
  const { thumbRev } = answer.data;
  await putThumb(key, { ...thumb, rev: thumbRev });
  return thumbRev;
}
