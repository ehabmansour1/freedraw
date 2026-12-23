import type { FileData } from '@/engine/types';
import { newId } from '../store';

/** Pictures from outside: always redrawn, so they are small, safe and free of hidden data such as the place a photo was taken. */

/** Longest side in pixels, and bytes, of a stored picture. */
const MAX_SIDE = 1600;
const MAX_BYTES = 1024 * 1024;
/** Tried in turn until the picture is small enough: quality, then share of the size. */
const STEPS: [quality: number, scale: number][] = [[0.86, 1], [0.72, 1], [0.6, 0.85], [0.5, 0.7], [0.45, 0.5], [0.4, 0.35]];

export const isSvg = (blob: Blob) => blob.type === 'image/svg+xml';

const dataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

/** Width and height that an SVG asks for; many only have a viewBox. */
function svgSize(source: string): { w: number; h: number } {
  const root = new DOMParser().parseFromString(source, 'image/svg+xml').documentElement;
  const px = (name: string) => {
    const v = root.getAttribute(name) ?? '';
    return /^[\d.]+(px)?$/.test(v) ? parseFloat(v) : 0;
  };
  const box = (root.getAttribute('viewBox') ?? '').split(/[\s,]+/).map(Number);
  const [bw, bh] = [box[2] || 300, box[3] || 150];
  const w = px('width') || (px('height') ? (px('height') * bw) / bh : bw);
  return { w, h: px('height') || (w * bh) / bw };
}

interface Drawable {
  source: CanvasImageSource;
  /** Size to show it at, which for a vector picture is not its number of pixels. */
  w: number;
  h: number;
  /** Largest useful scale: photos are never enlarged, vector pictures may be. */
  most: number;
}

/** As an image an SVG cannot run scripts or load anything. */
async function decodeSvg(blob: Blob): Promise<Drawable> {
  const { w, h } = svgSize(await blob.text());
  const image = new Image(w, h);
  image.src = await dataUrl(blob);
  await image.decode();
  return { source: image, w, h, most: 3 };
}

async function decode(blob: Blob): Promise<Drawable> {
  if (isSvg(blob)) return decodeSvg(blob);
  const bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' });
  return { source: bitmap, w: bitmap.width, h: bitmap.height, most: 1 };
}

const encode = (canvas: HTMLCanvasElement, type: string, quality: number) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));

async function hashOf(blob: Blob): Promise<string> {
  // Only secure pages have crypto.subtle. Without it equal pictures are stored twice, nothing worse.
  if (!crypto.subtle) return newId();
  const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

const MIMES: readonly string[] = ['image/webp', 'image/png', 'image/jpeg'] satisfies FileData['mime'][];

export interface Picture {
  file: FileData;
  /** Size to show it at, before it is fitted to the screen. */
  w: number;
  h: number;
}

/** Turns any picture the browser can read into one that can be stored, or throws. */
export async function readPicture(blob: Blob): Promise<Picture> {
  const { source, w, h, most } = await decode(blob);
  const fit = Math.min(most, MAX_SIDE / Math.max(w, h));
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('no canvas');
  for (const [quality, scale] of STEPS) {
    canvas.width = Math.max(1, Math.round(w * fit * scale));
    canvas.height = Math.max(1, Math.round(h * fit * scale));
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    // Browsers that cannot write webp answer with a png, which may be too large for a photo.
    let out = await encode(canvas, 'image/webp', quality);
    if (out && out.size > MAX_BYTES && out.type === 'image/png') out = await encode(canvas, 'image/jpeg', quality);
    if (!out || out.size > MAX_BYTES || !MIMES.includes(out.type)) continue;
    const file: FileData = { id: await hashOf(out), mime: out.type as FileData['mime'], dataUrl: await dataUrl(out), w: canvas.width, h: canvas.height };
    return { file, w, h };
  }
  throw new Error('picture too large');
}
