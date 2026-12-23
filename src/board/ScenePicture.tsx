'use client';

import { useEffect, useRef, useState } from 'react';
import { paintScene } from '@/engine/canvas';
import { loadFonts } from '@/engine/text';
import type { Lang, Scene } from '@/engine/types';
import { loadImages, subset, viewOf } from '@/export/view';
import { useTheme } from '@/lib/theme';
import s from './history.module.css';

/** A whole board fitted into its box, for looking only. */
export function ScenePicture({ scene, lang, label }: { scene: Scene; lang: Lang; label: string }) {
  const { theme } = useTheme();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);

  useEffect(() => {
    const watch = new ResizeObserver(([{ contentRect: r }]) => setSize({ w: r.width, h: r.height }));
    watch.observe(canvas.current!);
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    if (!size?.w || !size.h) return;
    let live = true;
    const part = subset(scene);
    void Promise.all([loadImages(part), loadFonts()]).then(([images]) => {
      const el = canvas.current;
      const target = live && el?.getContext('2d');
      if (!el || !target) return;
      const dpr = Math.min(devicePixelRatio, 2);
      el.width = Math.round(size.w * dpr);
      el.height = Math.round(size.h * dpr);
      const { els, ctx, box, paper } = viewOf(part, { lang, theme, scale: 1 });
      const z = Math.min(size.w / box.w, size.h / box.h, 1.5);
      const camera = { x: box.x + box.w / 2 - size.w / z / 2, y: box.y + box.h / 2 - size.h / z / 2, z };
      paintScene(target, { els, camera, viewport: size, dpr, rctx: ctx, paper, images });
    });
    return () => {
      live = false;
    };
  }, [scene, lang, theme, size]);

  return <canvas ref={canvas} role="img" aria-label={label} className={s.picture} />;
}
