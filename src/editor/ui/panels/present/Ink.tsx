'use client';

import { useEffect, useRef } from 'react';
import { useEditorApi } from '@/editor/context';
import { renderCtx } from '@/editor/paint/context';
import { paintOps } from '@/engine/canvas';
import { opsFor } from '@/engine/render';
import { STROKES, themed } from '@/engine/theme';
import type { PenEl, Pt } from '@/engine/types';
import { boardImages } from '../shared/images';
import { pen } from '../shared/make';
import s from './Present.module.css';

/** Strokes of the magic pen stay this long after the pen was lifted, and then fade. */
const STAY = 2000;
const FADE = 600;
const TRAIL = 520;
const WIDTH = 5;

interface Stroke {
  el: PenEl;
  /** Time the pen was lifted; null while drawing. */
  up: number | null;
}

interface Spot extends Pt {
  time: number;
}

/**
 * Laser and magic pen. Both draw on a canvas of their own that is never part
 * of the board: nothing here can be saved, undone or seen by others.
 */
export function Ink({ tool }: { tool: 'laser' | 'pen' }) {
  const editor = useEditorApi();
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext('2d')!;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    let strokes: Stroke[] = [];
    let trail: Spot[] = [];
    let live: { stroke: Stroke; pts: number[]; from: Pt; z: number } | null = null;
    let frame = 0;

    const fit = () => {
      canvas.width = canvas.clientWidth * dpr;
      canvas.height = canvas.clientHeight * dpr;
    };
    const watch = new ResizeObserver(fit);
    watch.observe(canvas);

    const drawTrail = (now: number, color: string) => {
      trail = trail.filter((p, i) => now - p.time < TRAIL || i === trail.length - 1);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.lineCap = 'round';
      for (const [width, tone, alpha] of [[9, color, 0.35], [4, color, 1]] as const) {
        ctx.strokeStyle = tone;
        for (let i = 1; i < trail.length; i++) {
          const age = 1 - (now - trail[i].time) / TRAIL;
          if (age <= 0) continue;
          ctx.globalAlpha = alpha * age;
          ctx.lineWidth = width * age;
          ctx.beginPath();
          ctx.moveTo(trail[i - 1].x, trail[i - 1].y);
          ctx.lineTo(trail[i].x, trail[i].y);
          ctx.stroke();
        }
      }
      const tip = trail[trail.length - 1];
      if (!tip) return;
      for (const [radius, tone, alpha] of [[10, color, 0.3], [5, color, 1], [2, '#ffffff', 1]] as const) {
        ctx.globalAlpha = alpha;
        ctx.fillStyle = tone;
        ctx.beginPath();
        ctx.arc(tip.x, tip.y, radius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    };

    const drawStrokes = (now: number) => {
      const state = editor.getState();
      const k = state.camera.z * dpr;
      const rctx = renderCtx(state);
      strokes = strokes.filter((x) => x.up === null || now - x.up < STAY + FADE);
      ctx.setTransform(k, 0, 0, k, -state.camera.x * k, -state.camera.y * k);
      for (const { el, up } of strokes) {
        const alpha = up === null ? 1 : Math.min(1, 1 - (now - up - STAY) / FADE);
        paintOps(ctx, opsFor(el, rctx), boardImages(editor).cache, { alpha });
      }
    };

    const draw = () => {
      frame = 0;
      const now = performance.now();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (tool === 'laser') drawTrail(now, themed(STROKES[1], editor.getState().theme));
      else drawStrokes(now);
      if (strokes.length || trail.length > 1) redraw();
    };
    const redraw = () => {
      frame ||= requestAnimationFrame(draw);
    };

    const local = (e: PointerEvent): Pt => {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const onDown = (e: PointerEvent) => {
      if (e.button || !e.isPrimary) return;
      canvas.setPointerCapture(e.pointerId);
      if (tool === 'laser') return;
      const { camera: c } = editor.getState();
      const p = local(e);
      const from = { x: c.x + p.x / c.z, y: c.y + p.y / c.z };
      const pts = [0, 0, e.pressure || 0.5];
      const stroke: Stroke = { el: pen(from, pts, { stroke: STROKES[1], strokeWidth: WIDTH / c.z }), up: null };
      strokes.push(stroke);
      live = { stroke, pts, from, z: c.z };
      redraw();
    };
    const onMove = (e: PointerEvent) => {
      if (tool === 'laser') {
        if (e.pointerType === 'mouse' || e.buttons) trail.push({ ...local(e), time: performance.now() });
      } else if (live) {
        const { camera: c } = editor.getState();
        for (const sample of e.getCoalescedEvents?.() ?? [e]) {
          const p = local(sample);
          live.pts.push(c.x + p.x / c.z - live.from.x, c.y + p.y / c.z - live.from.y, sample.pressure || 0.5);
        }
        // A new object, because the renderer remembers its drawing by element.
        live.stroke.el = { ...live.stroke.el, pts: [...live.pts] };
      } else return;
      redraw();
    };
    const onUp = () => {
      if (live) live.stroke.up = performance.now();
      live = null;
    };
    const onLeave = () => {
      trail = [];
      redraw();
    };

    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
    canvas.addEventListener('pointerleave', onLeave);
    const off = editor.subscribe((now, before) => now.camera !== before.camera && strokes.length && redraw());
    return () => {
      off();
      watch.disconnect();
      cancelAnimationFrame(frame);
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      canvas.removeEventListener('pointerleave', onLeave);
    };
  }, [editor, tool]);

  return <canvas ref={ref} className={s.ink} data-tool={tool} aria-hidden="true" />;
}
