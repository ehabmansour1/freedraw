import { paintOps, paintScene, type ImageCache } from '@/engine/canvas';
import { resolveLine } from '@/engine/connect';
import { growBox } from '@/engine/geometry';
import { drawAngle, opsFor, paintedBox } from '@/engine/render';
import { loadFonts, tuneText } from '@/engine/text';
import type { Box, El, Scene } from '@/engine/types';
import type { VideoOptions } from './options';
import { loadImages, subset, viewOf, type View } from './view';

/** A film of the board being drawn, element by element, in the order they lie on each other. */

const LONG_SIDE = 1920;
const FPS = 30;
const BIT_RATE = 8_000_000;
/** Milliseconds per element, before the whole film is fitted to its limits. */
const PACE = 260;
const SHORTEST = 3_000;
const LONGEST = 30_000;
/** Still picture at the end, so the result can be seen. */
const HOLD = 1_500;

const TYPES = ['video/mp4;codecs=avc1.640028', 'video/mp4;codecs=avc1.42E01F', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];

/** Type of film this browser can record, or null when it cannot record any. */
export const videoType = (): string | null =>
  typeof MediaRecorder === 'undefined' || !('captureStream' in HTMLCanvasElement.prototype) ? null : (TYPES.find((t) => MediaRecorder.isTypeSupported(t)) ?? null);

const ease = (t: number) => 1 - (1 - t) ** 3;

class Film {
  readonly canvas = document.createElement('canvas');
  /** Everything that is finished, so that each frame only draws what is moving. */
  private readonly finished = document.createElement('canvas');
  private readonly ctx: CanvasRenderingContext2D;
  private readonly back: CanvasRenderingContext2D;
  private readonly scale: number;
  private done = 0;

  constructor(
    private readonly view: View,
    private readonly images: ImageCache,
  ) {
    const { w, h } = view.box;
    this.scale = Math.min(LONG_SIDE / Math.max(w, h), 2);
    for (const c of [this.canvas, this.finished]) {
      // Video formats store colours in blocks of two pixels, so both sides have to be even.
      c.width = Math.max(2, Math.round((w * this.scale) / 2) * 2);
      c.height = Math.max(2, Math.round((h * this.scale) / 2) * 2);
    }
    const [ctx, back] = [this.canvas.getContext('2d'), this.finished.getContext('2d')];
    if (!ctx || !back) throw new Error('no canvas');
    this.ctx = ctx;
    this.back = back;
    this.scene(this.back, []);
    this.show(0);
  }

  private scene(ctx: CanvasRenderingContext2D, els: El[]) {
    const { box, paper, ctx: rctx } = this.view;
    const viewport = { w: this.canvas.width, h: this.canvas.height };
    paintScene(ctx, { els, camera: { x: box.x, y: box.y, z: this.scale }, viewport, dpr: 1, rctx, paper: paper ?? 'plain', images: this.images });
  }

  /** Shows the film at `at`, counted in elements: 2.5 is two finished ones and half of the third. */
  show(at: number) {
    const { els } = this.view;
    const whole = Math.min(els.length, Math.floor(at));
    for (; this.done < whole; this.done++) this.element(this.back, els[this.done]);
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.drawImage(this.finished, 0, 0);
    if (whole < els.length && at > whole) this.element(this.ctx, els[whole], ease(at - whole));
  }

  private element(ctx: CanvasRenderingContext2D, el: El, part = 1) {
    const { ctx: rctx, box, lang } = this.view;
    const k = this.scale;
    ctx.save();
    ctx.setTransform(k, 0, 0, k, -box.x * k, -box.y * k);
    tuneText(ctx);
    const angle = drawAngle(el, lang);
    if (angle) {
      ctx.translate(el.x + el.w / 2, el.y + el.h / 2);
      ctx.rotate(angle);
      ctx.translate(-el.x - el.w / 2, -el.y - el.h / 2);
    }
    let shown = el;
    if (part < 1) {
      // A stroke grows with the pen; everything else is uncovered in the direction of writing.
      if (el.type === 'pen') shown = { ...el, pts: el.pts.slice(0, Math.max(1, Math.round((el.pts.length / 3) * part)) * 3) };
      else this.uncover(ctx, el, part);
    }
    paintOps(ctx, opsFor(shown, rctx), this.images, { alpha: el.opacity / 100, detail: k });
    ctx.restore();
  }

  private uncover(ctx: CanvasRenderingContext2D, el: El, part: number) {
    const { ctx: rctx, lang } = this.view;
    const area: Box = growBox(paintedBox(el, rctx), 8);
    ctx.beginPath();
    if (el.type === 'line') {
      const { a, points } = resolveLine(el, rctx.resolve);
      const reach = Math.max(...points.map((p) => Math.hypot(p.x - a.x, p.y - a.y))) + 40;
      ctx.arc(a.x, a.y, reach * part, 0, Math.PI * 2);
    } else ctx.rect(lang === 'ar' ? area.x + area.w * (1 - part) : area.x, area.y, area.w * part, area.h);
    ctx.clip();
  }
}

/**
 * Records the replay. It takes as long as the film lasts, 30 seconds at most.
 * `onProgress` gets 0..1. Rejects with NotSupportedError where a browser cannot
 * record, and with AbortError when the signal stops it.
 */
export async function recordVideo(scene: Scene, o: VideoOptions, onProgress: (part: number) => void = () => {}): Promise<Blob> {
  const type = videoType();
  if (!type) throw new DOMException('This browser cannot record video', 'NotSupportedError');
  const part = subset(scene, o.ids);
  const [images] = await Promise.all([loadImages(part), loadFonts()]);
  const view = viewOf(part, o);
  const film = new Film(view, images);
  o.signal?.throwIfAborted();

  const drawing = Math.min(LONGEST, Math.max(SHORTEST, view.els.length * PACE));
  const stream = film.canvas.captureStream(FPS);
  const recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: BIT_RATE });
  const pieces: Blob[] = [];
  recorder.ondataavailable = (e) => void (e.data.size && pieces.push(e.data));
  const stopped = new Promise<void>((resolve, reject) => {
    recorder.onstop = () => resolve();
    recorder.onerror = () => reject(new DOMException('Recording failed', 'EncodingError'));
  });
  recorder.start(1_000);
  const began = performance.now();
  try {
    // A timer instead of animation frames: those stop completely while the tab is in the background.
    for (let t = 0; t < drawing + HOLD; t = performance.now() - began) {
      o.signal?.throwIfAborted();
      film.show((Math.min(1, t / drawing) * view.els.length));
      onProgress(Math.min(1, t / (drawing + HOLD)));
      await new Promise((r) => setTimeout(r, 1000 / FPS));
    }
    film.show(view.els.length);
  } finally {
    if (recorder.state !== 'inactive') recorder.stop();
    await stopped.catch(() => {});
    for (const track of stream.getTracks()) track.stop();
  }
  await stopped;
  onProgress(1);
  return new Blob(pieces, { type: type.split(';')[0] });
}
