'use client';

import { useEffect, useId, useRef, useState, type ComponentPropsWithRef } from 'react';
import { opsFor } from '@/engine/render';
import { DEFAULT_STYLE } from '@/engine/theme';
import type { FillStyle, ShapeEl, ShapeKind, StatusKey } from '@/engine/types';
import { useTheme } from '@/lib/theme';
import { cx } from './cx';
import { OpNodes } from './OpNodes';
import s from './SketchBox.module.css';

export interface SketchBoxProps extends ComponentPropsWithRef<'div'> {
  /** Fills the box with pencil lines in the colour of a status. */
  status?: StatusKey;
  /** Another seed is another wobble; neighbours should not share one. */
  seed?: number;
  kind?: Extract<ShapeKind, 'rect' | 'round' | 'ellipse' | 'speech'>;
  stroke?: string;
  strokeWidth?: number;
  fill?: string;
  fillStyle?: FillStyle;
}

const EMPTY = { ar: '', en: '' };

/** A box drawn by hand around its content. The drawing follows the size of the box. */
export function SketchBox({
  status, seed = 1, kind = 'rect', stroke = DEFAULT_STYLE.stroke, strokeWidth = 1.8, fill = DEFAULT_STYLE.fill,
  fillStyle = 'none', className, children, ...rest
}: SketchBoxProps) {
  const { theme } = useTheme();
  const uid = useId();
  const svg = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);

  useEffect(() => {
    const el = svg.current!;
    const watch = new ResizeObserver(([entry]) => {
      const w = Math.round(entry.contentRect.width);
      const h = Math.round(entry.contentRect.height);
      setSize((old) => (old?.w === w && old.h === h ? old : { w, h }));
    });
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  const patterned = (status && status !== 'plain') || (fillStyle !== 'none' && fillStyle !== 'solid');
  const shape = size && box({ status, seed, kind, stroke, strokeWidth, fill, fillStyle, ...size });

  return (
    <div className={cx(s.box, s[kind], size && s.drawn, patterned && s.patterned, className)} {...rest}>
      <svg ref={svg} className={s.lines} aria-hidden="true">
        {shape && (
          <OpNodes ops={opsFor(shape, { lang: 'ar', theme, statusNames: {}, resolve: () => undefined, all: () => [shape] })} uid={uid} />
        )}
      </svg>
      {children}
    </div>
  );
}

const box = (o: Required<Pick<ShapeEl, 'seed' | 'kind' | 'stroke' | 'strokeWidth' | 'fill' | 'fillStyle' | 'w' | 'h'>> & { status?: StatusKey }): ShapeEl => ({
  ...DEFAULT_STYLE,
  type: 'shape', id: 'box', x: 0, y: 0, angle: 0, groups: [], frame: null, locked: false, link: null, z: 'a0',
  version: 0, nonce: 0, updated: 0, deleted: false,
  title: EMPTY, body: EMPTY, font: 'hand', fontSize: 22, align: 'center', badge: null,
  ...o,
  status: o.status ?? null,
});
