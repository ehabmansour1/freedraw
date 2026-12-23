import { plain } from '@/engine/sketch';
import { outline } from '@/engine/geometry';
import type { Box, El, Op, Pt, Theme } from '@/engine/types';
import type { Snap } from '../snap';

/** Marks that tools draw over the board. Never part of the drawing, so they are exact, not sketchy. */

/** The accent colours of globals.css: a canvas cannot use CSS variables. */
const ACCENT: Record<Theme, string> = { light: '#1971c2', dark: '#74c0fc', chalk: '#ffe066' };
const GUIDE: Record<Theme, string> = { light: '#e64980', dark: '#faa2c1', chalk: '#ffc9c9' };

export const accent = (theme: Theme) => ACCENT[theme];

export const line = (d: string, stroke: string, sw: number, o: { alpha?: number; dash?: number[] } = {}): Op => ({
  t: 'path', d, stroke, sw, cap: 'round', ...o,
});

const n = (v: number) => Math.round(v * 1000) / 1000;
export const path = (...pts: Pt[]) => `M${pts.map((p) => `${n(p.x)} ${n(p.y)}`).join(' L')}`;
export const boxPath = (b: Box) => `M${n(b.x)} ${n(b.y)} h${n(b.w)} v${n(b.h)} h${n(-b.w)} Z`;
export const circlePath = (c: Pt, r: number) => `M${n(c.x - r)} ${n(c.y)} a${n(r)} ${n(r)} 0 1 0 ${n(2 * r)} 0 a${n(r)} ${n(r)} 0 1 0 ${n(-2 * r)} 0 Z`;

/** Guides and equal distances of a snap. */
export function snapOps({ guides, gaps }: Snap, theme: Theme, px: (v: number) => number): Op[] {
  const color = GUIDE[theme];
  const over = px(8);
  const tick = px(5);
  const lines = guides.map((g) =>
    g.axis === 'x' ? path({ x: g.at, y: g.from - over }, { x: g.at, y: g.to + over }) : path({ x: g.from - over, y: g.at }, { x: g.to + over, y: g.at }),
  );
  const measures = gaps.flatMap((g) => {
    // A guide through the middle of the boxes would hide the mark.
    const covered = guides.some((o) => o.axis !== g.axis && Math.abs(o.at - g.at) < tick);
    const at = (along: number, across: number): Pt => {
      const off = g.at + across + (covered ? px(16) : 0);
      return g.axis === 'x' ? { x: along, y: off } : { x: off, y: along };
    };
    return [path(at(g.from, 0), at(g.to, 0)), path(at(g.from, -tick), at(g.from, tick)), path(at(g.to, -tick), at(g.to, tick))];
  });
  return [
    ...(lines.length ? [line(lines.join(' '), color, px(1))] : []),
    ...(measures.length ? [line(measures.join(' '), color, px(2))] : []),
  ];
}

/** Outline around something a line is about to be attached to. */
export const targetOp = (el: El, theme: Theme, px: (v: number) => number): Op => line(plain(outline(el)), accent(theme), px(5), { alpha: 0.4 });

/** A turning arrow, for the handle that rotates. */
export function turnOps(c: Pt, r: number, color: string, sw: number): Op[] {
  const at = (a: number, d = r): Pt => ({ x: c.x + Math.cos(a) * d, y: c.y + Math.sin(a) * d });
  // Clockwise from the upper right almost all the way round, to a tip at the top that points right.
  const from = at(-Math.PI * 0.2);
  const tip = at(-Math.PI / 2);
  const wing = r * 0.62;
  const head = path({ x: tip.x - wing, y: tip.y - wing }, tip, { x: tip.x - wing, y: tip.y + wing });
  return [line(`M${n(from.x)} ${n(from.y)} A${n(r)} ${n(r)} 0 1 1 ${n(tip.x)} ${n(tip.y)} ${head}`, color, sw)];
}
