'use client';

import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { boundsOf } from '@/engine/geometry';
import { drawAngle, opsFor, type RenderCtx } from '@/engine/render';
import { fontsVersion, loadFonts } from '@/engine/text';
import type { El, FileData, Lang } from '@/engine/types';
import { useI18n } from '@/i18n';
import { useTheme } from '@/lib/theme';
import { cx } from './cx';
import { OpNodes } from './OpNodes';
import s from './Sketch.module.css';

export interface SketchProps {
  /** Elements in the space they should be seen in, bottom to top. */
  els: El[];
  /** Language of the texts; the page's language by default. */
  lang?: Lang;
  /** World units around the drawing. */
  padding?: number;
  /** Describes the picture. Without it the drawing is decoration. */
  title?: string;
  /** Draws the strokes one after the other when the picture first comes into view. */
  animate?: boolean;
  files?: Record<string, FileData>;
  className?: string;
}

const subscribeFonts = (changed: () => void) => {
  let live = true;
  void loadFonts().then(() => live && changed());
  return () => {
    live = false;
  };
};

/** Whole drawing, about two seconds however many elements there are. */
const TOTAL = 1600;
const STEP = 140;

/** Board elements as a picture inside a page, with the same renderer as the board. */
export function Sketch({ els, lang, padding = 24, title, animate, files, className }: SketchProps) {
  const i18n = useI18n();
  const { theme } = useTheme();
  const uid = useId();
  const svg = useRef<SVGSVGElement>(null);
  const [seen, setSeen] = useState(false);
  // Text is measured in the browser, so the server sends the empty frame only: -1.
  const fonts = useSyncExternalStore(subscribeFonts, fontsVersion, () => -1);

  useEffect(() => {
    if (!animate || !svg.current) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        setSeen(true);
        io.disconnect();
      },
      { threshold: 0.25 },
    );
    io.observe(svg.current);
    return () => io.disconnect();
  }, [animate]);

  const byId = new Map(els.map((e) => [e.id, e]));
  const ctx: RenderCtx = { lang: lang ?? i18n.lang, theme, statusNames: {}, resolve: (id) => byId.get(id), all: () => els };
  const box = boundsOf(els, ctx.resolve) ?? { x: 0, y: 0, w: 1, h: 1 };
  const view = [box.x - padding, box.y - padding, box.w + padding * 2, box.h + padding * 2].map((v) => Math.round(v * 10) / 10);
  const step = Math.min(STEP, TOTAL / els.length);

  return (
    <svg
      ref={svg}
      viewBox={view.join(' ')}
      className={cx(s.sketch, animate && !seen && s.waiting, className)}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      {fonts >= 0 &&
        els.map((el, i) => {
          const angle = drawAngle(el, ctx.lang);
          const turn = angle ? `rotate(${(angle * 180) / Math.PI} ${el.x + el.w / 2} ${el.y + el.h / 2})` : undefined;
          return (
            <g key={el.id} transform={turn} opacity={el.opacity < 100 ? el.opacity / 100 : undefined}>
              <OpNodes ops={opsFor(el, ctx)} uid={`${uid}${i}`} files={files} delay={animate ? i * step : undefined} />
            </g>
          );
        })}
    </svg>
  );
}
