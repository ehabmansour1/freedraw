'use client';

import { memo } from 'react';
import { cx, Sketch } from '@/components';
import { mirrorEl } from '@/engine/mirror';
import { bi, DEFAULT_STYLE, LINE_KIND } from '@/engine/theme';
import type { Base, FillStyle, LineKind, PenMode, Routing, ShapeKind, StatusKey, Style } from '@/engine/types';
import { useI18n } from '@/i18n';
import s from './samples.module.css';

/** Small pictures for buttons, drawn by the same engine as the board. */

const base = (w: number, h: number, o: Partial<Style> = {}): Base => ({
  ...DEFAULT_STYLE, ...o,
  id: 'sample', x: 0, y: 0, w, h, angle: 0, seed: 7, groups: [], frame: null, locked: false, link: null, z: 'a0',
  version: 0, nonce: 0, updated: 0, deleted: false,
});

/** Width and height that suit a shape; the others are a little wider than high. */
const SIZE: Partial<Record<ShapeKind, [number, number]>> = {
  ellipse: [40, 32], diamond: [42, 34], triangle: [38, 32], star: [36, 34], heart: [36, 32], cylinder: [30, 34], document: [38, 32],
};

export const ShapeSample = memo(function ShapeSample({ kind, className }: { kind: ShapeKind; className?: string }) {
  const [w, h] = SIZE[kind] ?? [42, 28];
  const el = { ...base(w, h, { strokeWidth: 1.9, roughness: 0.6 }), type: 'shape' as const, kind, title: bi(), body: bi(), font: 'hand' as const, fontSize: 12, align: 'center' as const, status: null, badge: null };
  return <Sketch els={[el]} padding={3} className={cx(s.drawn, className)} />;
});

/** A piece of paper filled the way a status or a fill style fills it. */
export const FillSample = memo(function FillSample({ status = null, fill, fillStyle = 'hachure', className }: {
  status?: StatusKey | null; fill?: string; fillStyle?: FillStyle; className?: string;
}) {
  const el = {
    ...base(34, 24, { strokeWidth: 1.6, roughness: 0.6, fillStyle, ...(fill && { fill }) }),
    type: 'shape' as const, kind: 'rect' as const, title: bi(), body: bi(), font: 'hand' as const, fontSize: 12, align: 'center' as const, status, badge: null,
  };
  return <Sketch els={[el]} padding={2} className={cx(!status && s.drawn, className)} />;
});

interface LineSampleProps extends Partial<Pick<Style, 'stroke' | 'strokeWidth' | 'strokeStyle' | 'roughness'>> {
  kind?: LineKind;
  routing?: Routing;
  w?: number;
  h?: number;
  className?: string;
}

/** A line that runs in the direction of reading of the page it is on. */
export const LineSample = memo(function LineSample({ kind = 'plain', routing = 'curve', w = 72, h = 10, className, ...style }: LineSampleProps) {
  const { lang } = useI18n();
  const el = {
    ...base(w, h, { strokeWidth: 1.9, ...style }),
    type: 'line' as const, kind, routing, bend: routing === 'curve' ? -h * 0.4 : 0,
    pts: [0, h, w, routing === 'curve' ? h * 0.6 : 0], startHead: LINE_KIND[kind].start, endHead: LINE_KIND[kind].end,
    start: null, end: null, label: bi(), labelAt: 0.5, fontSize: 12,
  };
  return <Sketch els={[lang === 'ar' ? mirrorEl(el) : el]} padding={9} className={cx(s.drawn, className)} />;
});

/** One quick wave, with the pressure of a hand. */
const WAVE = Array.from({ length: 25 }, (_, i) => {
  const t = i / 24;
  return [t * 74, 12 - Math.sin(t * Math.PI * 2.2) * 10 * (1 - t * 0.35), 0.35 + Math.sin(t * Math.PI) * 0.5];
}).flat();

export const PenSample = memo(function PenSample({ mode, color, className }: { mode: PenMode; color?: string; className?: string }) {
  const el = { ...base(74, 24, { strokeWidth: mode === 'marker' ? 2 : 2.4, stroke: color ?? DEFAULT_STYLE.stroke }), type: 'pen' as const, mode, pts: WAVE };
  return <Sketch els={[el]} padding={6} className={cx(s.drawn, className)} />;
});
