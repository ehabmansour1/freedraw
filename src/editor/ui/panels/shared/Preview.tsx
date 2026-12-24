'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { cx } from '@/components';
import { inTurn } from '@/components/turns';
import { paintScene } from '@/engine/canvas';
import { opsFor, sceneBox, type RenderCtx } from '@/engine/render';
import type { Box, Camera, DocSettings, El, Lang, Paper, Theme } from '@/engine/types';
import { cameraFor, type Size } from './camera';
import { useFonts } from './fonts';
import type { PreviewImages } from './images';
import s from './Preview.module.css';

export interface PreviewProps {
  /** In the view space of `lang`, bottom to top. */
  els: El[];
  images: PreviewImages;
  lang: Lang;
  theme: Theme;
  statusNames?: DocSettings['statusNames'];
  /** null leaves the background transparent. */
  paper?: Paper | null;
  /** Part of the board to show, cut out of its surroundings; everything by default. */
  box?: Box | null;
  /** CSS pixels around the content. */
  inset?: number;
  maxZoom?: number;
  /** Describes the picture; without it the preview is decoration. */
  label?: string;
  className?: string;
}

const NO_NAMES: DocSettings['statusNames'] = {};

/** Milliseconds of sketching before taps and scrolling get their turn. */
const SLICE = 40;

/** Hand-drawn outlines waver this far around their box. */
const WOBBLE = 6;

/** Clears what lies next to the box. */
function cutOut(ctx: CanvasRenderingContext2D, box: Box, camera: Camera, size: Size, dpr: number) {
  const left = (box.x - WOBBLE - camera.x) * camera.z;
  const top = (box.y - WOBBLE - camera.y) * camera.z;
  const right = left + (box.w + WOBBLE * 2) * camera.z;
  const bottom = top + (box.h + WOBBLE * 2) * camera.z;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, size.w, top);
  ctx.clearRect(0, bottom, size.w, size.h);
  ctx.clearRect(0, 0, left, size.h);
  ctx.clearRect(right, 0, size.w, size.h);
}

/** A piece of a board on a small canvas, painted by the same renderer as the board. */
export function Preview({
  els, images, lang, theme, statusNames = NO_NAMES, paper = null, box, inset = 12, maxZoom = 1.4, label, className,
}: PreviewProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState<Size | null>(null);
  const [loaded, setLoaded] = useState(0);
  const fonts = useFonts(els);

  useEffect(() => {
    const watch = new ResizeObserver(([entry]) => {
      const w = Math.round(entry.contentRect.width);
      const h = Math.round(entry.contentRect.height);
      if (w && h) setSize((old) => (old?.w === w && old.h === h ? old : { w, h }));
    });
    watch.observe(canvas.current!);
    return () => watch.disconnect();
  }, []);

  useEffect(() => images.onLoad(() => setLoaded((n) => n + 1)), [images]);

  const rctx = useMemo((): RenderCtx => {
    const byId = new Map(els.map((e) => [e.id, e]));
    return { lang, theme, statusNames, resolve: (id) => byId.get(id), all: () => els };
  }, [els, lang, theme, statusNames]);

  useEffect(() => {
    if (!size || fonts < 0) return;
    const paint = () => {
      const el = canvas.current;
      const ctx = el?.getContext('2d');
      if (!el || !ctx) return;
      const dpr = Math.min(3, window.devicePixelRatio || 1);
      el.width = Math.round(size.w * dpr);
      el.height = Math.round(size.h * dpr);
      const area = box ?? sceneBox(els, rctx);
      const camera = area ? cameraFor(area, size, { inset, maxZoom }) : { x: 0, y: 0, z: 1 };
      paintScene(ctx, { els, camera, viewport: size, dpr, rctx, paper, images: images.cache });
      if (box) cutOut(ctx, box, camera, size, dpr);
    };
    // A few elements at a time: many previews that appear together must not block the click that opened them.
    // The engine keeps what it sketched, so the painting at the end is quick.
    let sketched = 0;
    const sketch = () => {
      const end = performance.now() + SLICE;
      while (sketched < els.length && performance.now() < end) opsFor(els[sketched++], rctx);
      withdraw = inTurn(sketched < els.length ? sketch : paint);
    };
    let withdraw = inTurn(sketch);
    return () => withdraw();
  }, [size, fonts, loaded, els, rctx, box, inset, maxZoom, paper, images]);

  return <canvas ref={canvas} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true} className={cx(s.canvas, className)} />;
}
