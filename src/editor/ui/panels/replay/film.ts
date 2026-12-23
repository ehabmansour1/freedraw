import { paintScene, type ImageCache } from '@/engine/canvas';
import { drawAngle, opsFor, sceneBox, type RenderCtx } from '@/engine/render';
import { tuneText } from '@/engine/text';
import type { Camera, DocSettings, El, Lang, Paper, Theme } from '@/engine/types';
import { cameraFor, type Size } from '../shared/camera';
import { paintPart } from './strokes';
import { progressAt, type Timeline } from './timeline';

export interface FilmLook {
  lang: Lang;
  theme: Theme;
  paper: Paper;
  statusNames: DocSettings['statusNames'];
}

const above = (a: El, b: El) => a.z > b.z || (a.z === b.z && a.id > b.id);

/**
 * Shows a board at any moment of being drawn. What lies under and over the
 * element that is moving is kept in two pictures, so a frame costs little.
 */
export class Film {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly under: CanvasRenderingContext2D;
  private readonly over: CanvasRenderingContext2D;
  private readonly rctx: RenderCtx;
  private readonly camera: Camera;
  /** Finished elements in the two pictures, or -1 before the first frame. */
  private done = -1;
  private covered = false;

  constructor(
    canvas: HTMLCanvasElement,
    private readonly timeline: Timeline,
    /** Bottom to top. */
    private readonly els: El[],
    private readonly look: FilmLook,
    private readonly images: ImageCache,
    private readonly size: Size,
    private readonly dpr: number,
  ) {
    const picture = (c: HTMLCanvasElement) => {
      c.width = Math.round(size.w * dpr);
      c.height = Math.round(size.h * dpr);
      const ctx = c.getContext('2d');
      if (!ctx) throw new Error('no canvas');
      return ctx;
    };
    this.ctx = picture(canvas);
    this.under = picture(document.createElement('canvas'));
    this.over = picture(document.createElement('canvas'));
    const byId = new Map(els.map((e) => [e.id, e]));
    this.rctx = { lang: look.lang, theme: look.theme, statusNames: look.statusNames, resolve: (id) => byId.get(id), all: () => els };
    const box = sceneBox(els, this.rctx);
    this.camera = box ? cameraFor(box, size, { inset: 36, maxZoom: 1.6 }) : { x: 0, y: 0, z: 1 };
  }

  show(time: number) {
    const { done, part } = progressAt(this.timeline, time);
    if (done !== this.done) this.finish(done);
    const { ctx } = this;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.under.canvas, 0, 0);
    const step = this.timeline.steps.at(done);
    if (step && part > 0) this.element(step.el, part);
    if (this.covered) ctx.drawImage(this.over.canvas, 0, 0);
  }

  /** Brings the two pictures up to date. */
  private finish(done: number) {
    this.done = done;
    const { steps } = this.timeline;
    const ready = new Set(steps.slice(0, done).map((st) => st.el.id));
    const next = steps.at(done)?.el;
    const list = this.els.filter((e) => ready.has(e.id));
    const top = next ? list.filter((e) => above(e, next)) : [];
    this.scene(this.under, top.length ? list.filter((e) => !above(e, next!)) : list, this.look.paper);
    this.covered = top.length > 0;
    if (this.covered) this.scene(this.over, top, null);
  }

  private scene(ctx: CanvasRenderingContext2D, els: El[], paper: Paper | null) {
    paintScene(ctx, { els, camera: this.camera, viewport: this.size, dpr: this.dpr, rctx: this.rctx, paper, images: this.images });
  }

  private element(el: El, part: number) {
    const { ctx, camera } = this;
    const k = camera.z * this.dpr;
    ctx.save();
    ctx.setTransform(k, 0, 0, k, -camera.x * k, -camera.y * k);
    tuneText(ctx);
    const angle = drawAngle(el, this.look.lang);
    if (angle) {
      ctx.translate(el.x + el.w / 2, el.y + el.h / 2);
      ctx.rotate(angle);
      ctx.translate(-el.x - el.w / 2, -el.y - el.h / 2);
    }
    const alpha = el.opacity / 100;
    if (el.type === 'pen') {
      // The ink follows the pen, so only the points it has passed are drawn.
      const points = Math.max(2, Math.round((el.pts.length / 3) * part));
      paintPart(ctx, opsFor({ ...el, pts: el.pts.slice(0, points * 3) }, this.rctx), this.images, 1, alpha, k);
    } else paintPart(ctx, opsFor(el, this.rctx), this.images, part, alpha, k);
    ctx.restore();
  }
}
