import { paintOps, type ImageCache } from '@/engine/canvas';
import type { Op } from '@/engine/types';

/** Paints a drawing that is only partly done, the way a hand would do it. */

type PathOp = Extract<Op, { t: 'path' }>;
type TextOp = Extract<Op, { t: 'text' }>;

/** One stroke of the pen: a path between two lifts. */
interface Stroke {
  path: Path2D;
  length: number;
}

/** What happens in which part of the time: outline, then filling, then writing. */
interface Plan {
  op: Op;
  /** Share of the time in which this operation is drawn. */
  from: number;
  to: number;
}

const strokes = new WeakMap<PathOp, { list: Stroke[]; length: number; clip: Path2D | null }>();
const plans = new WeakMap<Op[], Plan[]>();
const alone = new WeakMap<Op, Op[]>();

let ruler: SVGPathElement | null = null;

function strokesOf(op: PathOp) {
  let known = strokes.get(op);
  if (!known) {
    ruler ??= document.createElementNS('http://www.w3.org/2000/svg', 'path');
    const path = ruler;
    const list = (op.d.match(/M[^M]*/g) ?? []).map((d) => {
      path.setAttribute('d', d);
      return { path: new Path2D(d), length: path.getTotalLength() };
    });
    known = { list, length: list.reduce((sum, st) => sum + st.length, 0), clip: op.clip ? new Path2D(op.clip) : null };
    strokes.set(op, known);
  }
  return known;
}

/** Shares a part of the time among operations by the work they are. */
function share(ops: Op[], from: number, to: number, work: (op: Op) => number): Plan[] {
  const total = ops.reduce((sum, op) => sum + work(op), 0) || 1;
  let at = from;
  return ops.map((op) => {
    const start = at;
    at += ((to - from) * work(op)) / total;
    return { op, from: start, to: at };
  });
}

/** Works out the plan for the operations of one element; they stay in painting order. */
export function planOf(ops: Op[], size: (op: Op) => number = (op) => (op.t === 'path' ? strokesOf(op).length : op.t === 'text' ? op.s.length : 1)): Plan[] {
  const outline = ops.filter((op) => op.t === 'path' && op.stroke && !op.clip);
  const hatching = ops.filter((op) => op.t === 'path' && op.stroke && op.clip);
  const flat = ops.filter((op) => op.t === 'image' || (op.t === 'path' && !op.stroke));
  const words = ops.filter((op) => op.t === 'text');
  const drawn = outline.length + hatching.length + flat.length;
  const writing = !words.length ? 1 : drawn ? 0.55 : 0;
  const filling = hatching.length || flat.length ? (outline.length ? writing * 0.6 : 0) : writing;
  const plan = new Map<Op, Plan>();
  for (const p of [
    ...share(outline, 0, filling, size),
    ...share(hatching, filling, writing, size),
    ...flat.map((op) => ({ op, from: filling, to: writing })),
    ...share(words, writing, 1, size),
  ]) plan.set(p.op, p);
  return ops.map((op) => plan.get(op)!);
}

/** Cuts a dash pattern off after `reach`; a solid line is one long dash. */
export function dashUntil(dash: number[] | undefined, reach: number): number[] {
  const out: number[] = [];
  let left = reach;
  for (let i = 0; dash?.length && left > 0; i++) {
    const piece = Math.min(left, dash[i % dash.length]);
    out.push(piece);
    left -= piece;
  }
  if (!dash?.length) out.push(reach);
  // The last entry is a gap that is longer than any stroke.
  if (out.length % 2 === 0) out.push(0);
  out.push(1e6);
  return out;
}

function paintStrokes(ctx: CanvasRenderingContext2D, op: PathOp, part: number, alpha: number) {
  const { list, length, clip } = strokesOf(op);
  ctx.save();
  if (clip) ctx.clip(clip);
  if (op.fill) {
    ctx.globalAlpha = alpha * (op.alpha ?? 1) * part;
    ctx.fillStyle = op.fill;
    for (const st of list) ctx.fill(st.path);
  }
  ctx.globalAlpha = alpha * (op.alpha ?? 1);
  ctx.strokeStyle = op.stroke!;
  ctx.lineWidth = op.sw ?? 1;
  ctx.lineCap = op.cap ?? 'butt';
  ctx.lineJoin = 'round';
  let left = length * part;
  for (const st of list) {
    if (left <= 0) break;
    ctx.setLineDash(left < st.length ? dashUntil(op.dash, left) : (op.dash ?? []));
    ctx.stroke(st.path);
    left -= st.length;
  }
  ctx.restore();
}

/** Words appear along the line from where reading starts. Single letters would break the joins of Arabic. */
function uncover(ctx: CanvasRenderingContext2D, op: TextOp, part: number) {
  ctx.font = `${op.weight ?? 400} ${op.size}px ${op.font}`;
  ctx.direction = op.dir;
  const w = ctx.measureText(op.s).width + op.size;
  const left = (op.anchor === 'left' ? op.x : op.anchor === 'right' ? op.x - w + op.size : op.x - (w - op.size) / 2) - op.size / 2;
  const seen = w * part;
  ctx.beginPath();
  ctx.rect(op.dir === 'rtl' ? left + w - seen : left, op.y - op.size * 1.5, seen, op.size * 2.4);
  ctx.clip();
}

export function paintPart(ctx: CanvasRenderingContext2D, ops: Op[], images: ImageCache, part: number, alpha: number, detail: number) {
  let plan = plans.get(ops);
  if (!plan) plans.set(ops, (plan = planOf(ops)));
  for (const { op, from, to } of plan) {
    const p = to > from ? Math.min(1, (part - from) / (to - from)) : part >= to ? 1 : 0;
    if (p <= 0) continue;
    let single = alone.get(op);
    if (!single) alone.set(op, (single = [op]));
    // Far away the renderer replaces hatching with a tint, which can only fade in.
    if (op.t === 'path' && op.stroke && p < 1 && !(op.clip && detail < 0.33)) {
      paintStrokes(ctx, op, p, alpha);
      continue;
    }
    ctx.save();
    if (op.t === 'text' && p < 1) uncover(ctx, op, p);
    paintOps(ctx, single, images, { alpha: op.t === 'text' ? alpha : alpha * p, detail });
    ctx.restore();
  }
}
