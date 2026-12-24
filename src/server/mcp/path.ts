import { pointsBox } from '@/engine/geometry';
import type { Binding, Lang, LineEl, PenEl, Pt } from '@/engine/types';

/** Where arrows and pen strokes run, from points as they lie on the board. */

export type GivenPoint = [number, number] | [number, number, number];

export function lineThrough(way: Pt[]): Pick<LineEl, 'x' | 'y' | 'w' | 'h' | 'pts'> {
  const box = pointsBox(way);
  return { ...box, pts: way.flatMap((p) => [p.x - box.x, p.y - box.y]) };
}

export function strokeThrough(points: GivenPoint[]): Pick<PenEl, 'x' | 'y' | 'w' | 'h' | 'pts'> {
  const box = pointsBox(points.map(([x, y]) => ({ x, y })));
  return { ...box, pts: points.flatMap(([x, y, pressure]) => [x - box.x, y - box.y, pressure ?? 0.5]) };
}

export const pointsOf = (line: LineEl): Pt[] =>
  Array.from({ length: line.pts.length / 2 }, (_, i) => ({ x: line.x + line.pts[i * 2], y: line.y + line.pts[i * 2 + 1] }));

/** Between two arrows that connect the same items: room for the words of both. */
export const APART = 44;

/** Which two items an arrow connects, in whatever direction. */
export const pairOf = ({ start, end }: LineEl) => start && end && [start.id, end.id].sort().join(' ');

/** A bend counts from the direction of an arrow, and those that connect the same items may run in both. */
export const bendSign = (line: LineEl) => (line.start && line.end && line.start.id > line.end.id ? -1 : 1);

/** The smallest bend that keeps an arrow off `others` between the same two items. */
export function bendBeside(line: LineEl, others: LineEl[]): number {
  const pair = pairOf(line);
  const used = others.filter((el) => pair && pairOf(el) === pair && el.pts.length <= 4).map((el) => el.bend * bendSign(el));
  for (let i = 0; i <= used.length * 2; i++) {
    const bend = Math.ceil(i / 2) * (i % 2 ? 1 : -1) * APART;
    if (!used.some((one) => Math.abs(one - bend) < APART - 1)) return bend ? bend * bendSign(line) : 0;
  }
  return 0;
}

export const SIDES = ['middle', 'top', 'bottom', 'start', 'end'] as const;
export type Side = (typeof SIDES)[number];

/** Holds on to an item. In the middle, the end moves along the outline to wherever the arrow comes from. */
export function holdOn(id: string, side: Side, lang: Lang): Binding {
  const start = lang === 'ar' ? 1 : 0;
  const [fx, fy] = { middle: [0.5, 0.5], top: [0.5, 0], bottom: [0.5, 1], start: [start, 0.5], end: [1 - start, 0.5] }[side];
  return { id, fx, fy };
}
