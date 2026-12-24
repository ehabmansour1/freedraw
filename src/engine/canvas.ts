import { drawAngle, opsFor, paintedBox, type RenderCtx } from './render';
import type { ImageSource } from './render/images';
import { haloWidth } from './render/paint';
import { paintPaper } from './render/paper';
import { corners, curve, ellipse, hachure, hash, plain, polygon, rng } from './sketch';
import { studio } from './studio';
import { tuneText } from './text';
import type { Box, Camera, El, Op, Paper } from './types';

/** Draws primitives and whole boards on a 2D canvas. */

export { ImageCache, type ImageSource } from './render/images';
export { paintPaper, type PaperView } from './render/paper';

interface Prepared {
  path: Path2D;
  clip: Path2D | null;
}

/** Parsing path strings costs far more than drawing them, so parsed paths live as long as the ops do. */
const parsed = new WeakMap<Op[], (Prepared | null)[]>();

function prepare(ops: Op[]): (Prepared | null)[] {
  let list = parsed.get(ops);
  if (!list) {
    list = ops.map((op) => (op.t === 'path' ? { path: studio().path(op.d), clip: op.clip ? studio().path(op.clip) : null } : null));
    parsed.set(ops, list);
  }
  return list;
}

export interface PaintOptions {
  /** Opacity of the whole element, 0..1. */
  alpha?: number;
  /** Device pixels per world unit. Lets far-away details be drawn cheaply. */
  detail?: number;
}

/** Pencil patterns closer than this many pixels are painted as the flat tint they look like. */
const PATTERN_GAP = 8;
const TINT = 0.38;

export function paintOps(ctx: CanvasRenderingContext2D, ops: Op[], images: ImageSource, o: PaintOptions = {}) {
  const alpha = o.alpha ?? 1;
  const detail = o.detail ?? 8;
  const paths = prepare(ops);
  for (let i = 0; i < ops.length; i++) {
    const op = ops[i];
    if (op.t === 'path') {
      const p = paths[i];
      if (p) paintPath(ctx, op, p, alpha, detail);
    } else if (op.t === 'text') {
      ctx.globalAlpha = alpha;
      paintText(ctx, op, detail);
    } else {
      ctx.globalAlpha = alpha;
      const image = images.get(op.fileId);
      if (image) ctx.drawImage(image, op.x, op.y, op.w, op.h);
      else paintOps(ctx, placeholder(op), images, o);
    }
  }
  ctx.globalAlpha = 1;
}

function paintPath(ctx: CanvasRenderingContext2D, op: Extract<Op, { t: 'path' }>, { path, clip }: Prepared, alpha: number, detail: number) {
  ctx.globalAlpha = alpha * (op.alpha ?? 1);
  if (clip && op.stroke && PATTERN_GAP * detail < 2.6) {
    ctx.globalAlpha *= TINT;
    ctx.fillStyle = op.stroke;
    ctx.fill(clip);
    return;
  }
  if (clip) {
    ctx.save();
    ctx.clip(clip);
  }
  if (op.blend) ctx.globalCompositeOperation = op.blend;
  if (op.fill) {
    ctx.fillStyle = op.fill;
    ctx.fill(path);
  }
  if (op.stroke) {
    ctx.strokeStyle = op.stroke;
    ctx.lineWidth = op.sw ?? 1;
    ctx.lineCap = op.cap ?? 'butt';
    ctx.lineJoin = 'round';
    if (op.dash) ctx.setLineDash(op.dash);
    ctx.stroke(path);
    if (op.dash) ctx.setLineDash([]);
  }
  if (op.blend) ctx.globalCompositeOperation = 'source-over';
  if (clip) ctx.restore();
}

function paintText(ctx: CanvasRenderingContext2D, op: Extract<Op, { t: 'text' }>, detail: number) {
  const px = op.size * detail;
  ctx.fillStyle = op.fill;
  if (px < 3) {
    // Unreadable anyway: a soft bar shows that something is written here.
    const w = op.s.length * op.size * 0.4;
    const x = op.anchor === 'left' ? op.x : op.anchor === 'right' ? op.x - w : op.x - w / 2;
    ctx.globalAlpha *= 0.4;
    ctx.fillRect(x, op.y - op.size * 0.5, w, op.size * 0.4);
    return;
  }
  ctx.font = `${op.weight ?? 400} ${op.size}px ${op.font}`;
  ctx.direction = op.dir;
  ctx.textAlign = op.anchor;
  if (op.halo && px > 7) {
    ctx.strokeStyle = op.halo;
    ctx.lineWidth = haloWidth(op.size);
    ctx.lineJoin = 'round';
    ctx.strokeText(op.s, op.x, op.y);
  }
  ctx.fillText(op.s, op.x, op.y);
}

const placeholders = new WeakMap<Op, Op[]>();

/** A grey sketch of a picture, until the real one has arrived. */
function placeholder(op: Extract<Op, { t: 'image' }>): Op[] {
  let ops = placeholders.get(op);
  if (ops) return ops;
  const r = rng(hash(op.fileId));
  const { x, y, w, h } = op;
  const pts = corners(op);
  const at = (fx: number, fy: number) => ({ x: x + w * fx, y: y + h * fy });
  const size = Math.min(w, h) * 0.08;
  const line = { t: 'path', stroke: '#adb5bd', sw: 1.6, cap: 'round' } as const;
  const hills = [at(0.12, 0.82), at(0.24, 0.6), at(0.36, 0.44), at(0.48, 0.6), at(0.56, 0.7), at(0.66, 0.56), at(0.76, 0.6), at(0.88, 0.82)];
  ops = [
    { t: 'path', d: hachure(r, op), stroke: '#ced4da', sw: 2, cap: 'round', clip: plain(pts), alpha: 0.45 },
    { ...line, d: polygon(r, pts, { amp: 0.5 }) },
    { ...line, d: curve(r, hills, { passes: 1 }) },
    { ...line, d: ellipse(r, at(0.72, 0.28), size, size, { passes: 1 }) },
  ];
  placeholders.set(op, ops);
  return ops;
}

/* ------------------------------------------------------------------- scene */

export interface ScenePaint {
  /** View space, bottom to top. */
  els: El[];
  camera: Camera;
  /** CSS pixels. */
  viewport: { w: number; h: number };
  dpr: number;
  rctx: RenderCtx;
  /** null leaves the canvas transparent. */
  paper: Paper | null;
  images: ImageSource;
  /** Ids of elements that something else draws right now. */
  skip?: ReadonlySet<string>;
}

/** Paints a whole board. Only what the camera sees is drawn, or even computed. */
export function paintScene(ctx: CanvasRenderingContext2D, s: ScenePaint) {
  const { camera, viewport, dpr, rctx } = s;
  const scale = camera.z * dpr;
  if (s.paper) paintPaper(ctx, { paper: s.paper, theme: rctx.theme, camera, viewport, dpr });
  ctx.save();
  if (!s.paper) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, viewport.w * dpr, viewport.h * dpr);
  }
  const place = () => ctx.setTransform(scale, 0, 0, scale, -camera.x * scale, -camera.y * scale);
  place();
  tuneText(ctx);
  const view = { x: camera.x, y: camera.y, w: viewport.w / camera.z, h: viewport.h / camera.z };
  for (const el of s.els) {
    if (el.deleted || s.skip?.has(el.id)) continue;
    const angle = drawAngle(el, rctx.lang);
    if (!visible(paintedBox(el, rctx), el, angle, view)) continue;
    if (angle) {
      const cx = el.x + el.w / 2;
      const cy = el.y + el.h / 2;
      ctx.translate(cx, cy);
      ctx.rotate(angle);
      ctx.translate(-cx, -cy);
    }
    paintOps(ctx, opsFor(el, rctx), s.images, { alpha: el.opacity / 100, detail: scale });
    if (angle) place();
  }
  ctx.restore();
}

function visible(b: Box, el: El, angle: number, view: Box): boolean {
  if (!angle) return b.x < view.x + view.w && b.x + b.w > view.x && b.y < view.y + view.h && b.y + b.h > view.y;
  // Turned elements stay inside the circle around their centre.
  const cx = el.x + el.w / 2;
  const cy = el.y + el.h / 2;
  const r = Math.hypot(Math.max(cx - b.x, b.x + b.w - cx), Math.max(cy - b.y, b.y + b.h - cy));
  return cx - r < view.x + view.w && cx + r > view.x && cy - r < view.y + view.h && cy + r > view.y;
}
