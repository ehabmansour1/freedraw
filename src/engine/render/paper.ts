import { studio } from '../studio';
import { dotColor, paperColor, themed } from '../theme';
import type { Camera, Paper, Theme } from '../types';

/** The sheet under the drawing. Marks live in world units and thin out when the board is far away. */

export const DOT_PITCH = 24;
/** Where a dot sits in its cell and how big it is, as on the original map. */
export const DOT_AT = 2;
export const DOT_R = 1.3;
export const GRID_MAJOR = 5;
export const LINE_PITCH = 36;
/** One row of the handwriting sheet: letter tops, teeth, baseline, descenders. */
export const SCRIPT_ROW = 96;
export const SCRIPT_BASE = 48;
export const SCRIPT_GUIDES = [0, 24, 72];

/** The baseline of the handwriting sheet: clearly stronger than its guides, still quieter than ink. */
export const baseline = (theme: Theme) => ({ color: themed('#adb5bd', theme), alpha: theme === 'light' ? 0.75 : 0.4 });

/** Marks closer than this on screen (24 units at 40%) start to fade… */
const CLOSE = 9.6;
/** …and are gone at half of it. */
const GONE = CLOSE / 2;

export interface PaperView {
  paper: Paper;
  theme: Theme;
  camera: Camera;
  /** CSS pixels. */
  viewport: { w: number; h: number };
  dpr: number;
}

/** Fills the whole canvas with paper. Leaves the canvas state as it was. */
export function paintPaper(ctx: CanvasRenderingContext2D, v: PaperView) {
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = paperColor(v.theme);
  ctx.fillRect(0, 0, v.viewport.w * v.dpr, v.viewport.h * v.dpr);
  if (v.paper === 'dots') paintDots(ctx, v);
  else if (v.paper !== 'plain') paintRules(ctx, v);
  ctx.restore();
}

/**
 * Calls `mark` for every spacing worth drawing, finest first. Each level keeps
 * every `factor`-th mark of the one before, so marks stay in place as the board
 * moves away and only the ones in between disappear.
 */
function levels(pitch: number, factor: number, z: number, mark: (pitch: number, alpha: number, level: number) => void) {
  let level = 0;
  while (pitch * z < CLOSE) {
    pitch *= factor;
    level++;
  }
  const finer = pitch / factor;
  const alpha = (finer * z - GONE) / (CLOSE - GONE);
  if (level && alpha > 0) mark(finer, alpha, level - 1);
  mark(pitch, 1, level);
}

let tile: { key: string; canvas: HTMLCanvasElement } | null = null;

/** Dots as a repeating tile: one draw call however many thousands are visible. */
function paintDots(ctx: CanvasRenderingContext2D, { theme, camera, viewport, dpr }: PaperView) {
  const scale = camera.z * dpr;
  levels(DOT_PITCH, 4, camera.z, (pitch, alpha) => {
    const cell = pitch * scale;
    const n = Math.max(1, Math.ceil(96 / cell));
    // Tiles have whole pixels; the pattern is stretched by the small rest.
    const size = Math.ceil(cell * n);
    const stretch = (cell * n) / size;
    const r = Math.max(DOT_R * scale, 0.6 * dpr) / stretch;
    const key = `${theme} ${size} ${n} ${r}`;
    if (tile?.key !== key) {
      const canvas = studio().canvas();
      canvas.width = canvas.height = size;
      const t = canvas.getContext('2d');
      if (!t) return;
      t.fillStyle = dotColor(theme);
      t.beginPath();
      for (let i = 0; i < n * n; i++) {
        const x = ((i % n) + 0.5) * (size / n);
        const y = (Math.floor(i / n) + 0.5) * (size / n);
        t.moveTo(x + r, y);
        t.arc(x, y, r, 0, Math.PI * 2);
      }
      t.fill();
      tile = { key, canvas };
    }
    const pattern = ctx.createPattern(tile.canvas, 'repeat');
    if (!pattern) return;
    const origin = (cam: number) => ((DOT_AT - cam) * scale - cell / 2) % (cell * n);
    pattern.setTransform(studio().matrix([stretch, 0, 0, stretch, origin(camera.x), origin(camera.y)]));
    ctx.globalAlpha = alpha;
    ctx.fillStyle = pattern;
    ctx.fillRect(0, 0, viewport.w * dpr, viewport.h * dpr);
  });
}

function paintRules(ctx: CanvasRenderingContext2D, { paper, theme, camera, viewport, dpr }: PaperView) {
  const { z } = camera;
  const w = viewport.w * dpr;
  const h = viewport.h * dpr;
  /** Parallel lines at offset + n * pitch, in world units. */
  const rule = (axis: 'x' | 'y', pitch: number, offset: number, alpha: number, width: number, color: string) => {
    const end = axis === 'x' ? w : h;
    ctx.beginPath();
    const first = Math.ceil((camera[axis] - offset) / pitch);
    for (let i = first; ; i++) {
      const at = (offset + i * pitch - camera[axis]) * z * dpr;
      if (at > end) break;
      ctx.moveTo(axis === 'x' ? at : 0, axis === 'x' ? 0 : at);
      ctx.lineTo(axis === 'x' ? at : w, axis === 'x' ? h : at);
    }
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(0.8, Math.min(2, z)) * width * dpr;
    ctx.stroke();
  };
  const faint = dotColor(theme);
  if (paper === 'grid') {
    levels(DOT_PITCH, GRID_MAJOR, z, (pitch, alpha, level) => {
      for (const axis of ['x', 'y'] as const) {
        rule(axis, pitch, 0, alpha, level ? 1.6 : 1, faint);
        if (!level) rule(axis, pitch * GRID_MAJOR, 0, 1, 1.6, faint);
      }
    });
  } else if (paper === 'lines') {
    levels(LINE_PITCH, 4, z, (pitch, alpha) => rule('y', pitch, 0, alpha, 1.3, faint));
  } else {
    const base = baseline(theme);
    const guides = Math.min(1, (DOT_PITCH * z - GONE) / (CLOSE - GONE));
    if (guides > 0) for (const y of SCRIPT_GUIDES) rule('y', SCRIPT_ROW, y, guides, 1, faint);
    levels(SCRIPT_ROW, 4, z, (pitch, alpha) => rule('y', pitch, SCRIPT_BASE, alpha * base.alpha, 1.7, base.color));
  }
}
