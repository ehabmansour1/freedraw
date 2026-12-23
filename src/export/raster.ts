import { paintScene, type ImageSource } from '@/engine/canvas';
import type { Box } from '@/engine/types';
import { deflate } from './binary';
import type { View } from './view';

/** A view as pixels, in pieces small enough for every browser. */

/** Largest canvas that phones allow, in pixels and per side. */
const MAX_AREA = 4096 * 4096;
const MAX_SIDE = 8192;
/** Largest picture made at all: beyond it the scale goes down instead. */
const MAX_PIXELS = 80_000_000;
const MAX_LENGTH = 24_000;
const TILE_W = 4096;
const TILE_H = 512;

/** Pixels, counted from the top-left corner of the view's box. */
export type Area = Box;

export class Raster {
  readonly w: number;
  readonly h: number;
  readonly scale: number;
  private canvas: HTMLCanvasElement | null = null;

  constructor(
    private readonly view: View,
    private readonly images: ImageSource,
    scale = 2,
  ) {
    const { w, h } = view.box;
    this.scale = Math.min(scale, Math.sqrt(MAX_PIXELS / Math.max(1, w * h)), MAX_LENGTH / Math.max(1, w, h));
    this.w = Math.max(1, Math.round(w * this.scale));
    this.h = Math.max(1, Math.round(h * this.scale));
  }

  /** The whole view on one canvas, or null when it is too big for that. */
  whole(): HTMLCanvasElement | null {
    if (this.w * this.h > MAX_AREA || Math.max(this.w, this.h) > MAX_SIDE) return null;
    return this.draw({ x: 0, y: 0, w: this.w, h: this.h }, false).canvas;
  }

  /** Draws one part on the canvas this object keeps for it. */
  private draw(a: Area, reading: boolean): CanvasRenderingContext2D {
    const canvas = (this.canvas ??= document.createElement('canvas'));
    canvas.width = a.w;
    canvas.height = a.h;
    const ctx = canvas.getContext('2d', { willReadFrequently: reading });
    if (!ctx) throw new Error('no canvas');
    const { box, els, ctx: rctx, paper } = this.view;
    const camera = { x: box.x + a.x / this.scale, y: box.y + a.y / this.scale, z: this.scale };
    paintScene(ctx, { els, camera, viewport: { w: a.w, h: a.h }, dpr: 1, rctx, paper, images: this.images });
    return ctx;
  }

  /**
   * All pixels as compressed PNG scanlines, drawn strip by strip. PDF reads the
   * same format. Without alpha a pixel takes three bytes instead of four.
   */
  scanlines(alpha: boolean): Promise<Uint8Array<ArrayBuffer>> {
    return deflate(this.strips(alpha ? 4 : 3));
  }

  private *strips(bytes: 3 | 4): Generator<Uint8Array<ArrayBuffer>> {
    const row = this.w * bytes + 1;
    let above = new Uint8Array(this.w * bytes);
    for (let y = 0; y < this.h; y += TILE_H) {
      const h = Math.min(TILE_H, this.h - y);
      const plain = new Uint8Array(this.w * bytes * h);
      for (let x = 0; x < this.w; x += TILE_W) {
        const w = Math.min(TILE_W, this.w - x);
        const { data } = this.draw({ x, y, w, h }, true).getImageData(0, 0, w, h);
        for (let j = 0; j < h; j++) {
          let to = (j * this.w + x) * bytes;
          for (let from = j * w * 4, end = from + w * 4; from < end; from += 4) {
            plain[to++] = data[from];
            plain[to++] = data[from + 1];
            plain[to++] = data[from + 2];
            if (bytes === 4) plain[to++] = data[from + 3];
          }
        }
      }
      // Every byte minus the one above it: drawings are mostly empty paper, so this is mostly zeros.
      const out = new Uint8Array(row * h);
      const wide = this.w * bytes;
      for (let j = 0; j < h; j++) {
        const at = j * row;
        // The first row stands alone. Chrome's PDF reader starts over at every zoom without
        // forgetting the last row it saw, and "the one above" would then be that row.
        out[at] = y + j ? 2 : 0;
        for (let i = 0; i < wide; i++) out[at + 1 + i] = plain[j * wide + i] - (j ? plain[(j - 1) * wide + i] : above[i]);
      }
      above = plain.slice((h - 1) * wide);
      yield out;
    }
  }

  /** Phones keep the memory of a canvas until it is emptied. */
  free() {
    if (this.canvas) this.canvas.width = this.canvas.height = 0;
    this.canvas = null;
  }
}

export const canvasBlob = (canvas: HTMLCanvasElement, type: string, quality?: number) =>
  new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('no picture'))), type, quality));
