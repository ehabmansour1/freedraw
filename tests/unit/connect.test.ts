import { describe, expect, it } from 'vitest';
import { bakeLine, bendTo, bindingAt, portPoints, resolveLine, type LineGeom, type Resolve } from '@/engine/connect';
import { center, distanceTo, elBox, inPolygon, outline, rotate } from '@/engine/geometry';
import { mirrorEl } from '@/engine/mirror';
import { rng, type Rng } from '@/engine/sketch';
import { bi, DEFAULT_STYLE } from '@/engine/theme';
import type { Binding, El, LineEl, Pt, Routing, ShapeEl, ShapeKind } from '@/engine/types';

const base = (id: string) => ({
  ...DEFAULT_STYLE, id, angle: 0, seed: 1, groups: [], frame: null, locked: false, link: null, z: 'a0', version: 1, nonce: 1, updated: 0, deleted: false,
});
const shape = (id: string, x: number, y: number, w: number, h: number, kind: ShapeKind = 'rect', angle = 0): ShapeEl => ({
  ...base(id), type: 'shape', x, y, w, h, kind, angle, title: bi(), body: bi(), font: 'hand', fontSize: 22, align: 'center', status: null, badge: null,
});
const to = (id: string, fx = 0.5, fy = 0.5): Binding => ({ id, fx, fy });
const line = (start: Binding | null, end: Binding | null, o: Partial<LineEl> = {}): LineEl => ({
  ...base('line'), type: 'line', x: 0, y: 0, w: 100, h: 0, pts: [0, 0, 100, 0], kind: 'flow', routing: 'curve', bend: 0, startHead: 'none', endHead: 'arrow',
  start, end, label: bi(), labelAt: 0.5, fontSize: 16, ...o,
});
const among = (...els: El[]): Resolve => (id) => els.find((e) => e.id === id);
const nothing: Resolve = () => undefined;
const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
const expectAt = (p: Pt, x: number, y: number, digits = 6) => {
  expect(p.x).toBeCloseTo(x, digits);
  expect(p.y).toBeCloseTo(y, digits);
};
const ROUTINGS: Routing[] = ['curve', 'straight', 'elbow'];

/** Two boxes on one level, 200 apart. */
const A = shape('A', 0, 0, 100, 60);
const B = shape('B', 300, 0, 100, 60);

describe('ends', () => {
  it.each(ROUTINGS)('stops at the outline with a gap of 7 and 9 (%s)', (routing) => {
    const g = resolveLine(line(to('A'), to('B'), { routing }), among(A, B));
    expectAt(g.a, 107, 30);
    expectAt(g.b, 291, 30);
    expectAt(g.tb, 1, 0);
    expectAt(g.ta, -1, 0);
    expect(g.d).toMatch(/^M107 30 L291 30$/);
  });

  it('aims from middle to middle', () => {
    const c = shape('C', 260, 300, 120, 80, 'ellipse');
    const g = resolveLine(line(to('A'), to('C')), among(A, c));
    const [p, q] = [center(A), center(c)];
    for (const end of [g.a, g.b]) expect(Math.abs((q.x - p.x) * (end.y - p.y) - (q.y - p.y) * (end.x - p.x)) / dist(p, q)).toBeLessThan(1e-6);
    // The gap is measured along the line.
    const outlineDistance = distanceTo(g.b, outline(c), true);
    expect(outlineDistance).toBeGreaterThan(6);
    expect(outlineDistance).toBeLessThanOrEqual(9.01);
  });

  it('follows the rotation of the shape', () => {
    const turned = shape('B', 300, -20, 100, 100, 'rect', Math.PI / 4);
    const g = resolveLine(line(to('A'), to('B')), among(A, turned));
    // A square standing on its corner reaches 70.7 from its centre.
    expectAt(g.b, 350 - Math.SQRT1_2 * 100 - 9, 30, 4);
  });

  it('attaches at an edge point and leaves at a right angle to the edge', () => {
    const g = resolveLine(line(to('A', 1, 0.25), to('B', 0.5, 0)), among(A, B));
    expectAt(g.a, 107, 15);
    expectAt(g.b, 350, -9);
    const turned = shape('A', 0, 0, 100, 60, 'rect', Math.PI / 2);
    const r = resolveLine(line(to('A', 1, 0.5), to('B')), among(turned, B));
    expectAt(r.a, 50, 30 + 50 + 7);
  });

  it('uses the stored point when the element is gone or deleted', () => {
    const l = line(to('A'), to('gone'), { x: 10, y: 20, pts: [0, 0, 200, 50] });
    expectAt(resolveLine(l, nothing).a, 10, 20);
    expectAt(resolveLine(l, nothing).b, 210, 70);
    expectAt(resolveLine(l, among({ ...A, deleted: true })).a, 10, 20);
    expectAt(resolveLine(l, among(A)).b, 210, 70);
  });

  it('shortens the gaps between close shapes instead of turning the arrow round', () => {
    for (const routing of ROUTINGS) {
      for (const gap of [1, 4, 10, 20, 40]) {
        const g = resolveLine(line(to('A'), to('B'), { routing }), among(A, { ...B, x: 100 + gap }));
        expect(g.b.x).toBeGreaterThan(g.a.x);
        expect(g.a.x).toBeGreaterThan(100);
        expect(g.b.x).toBeLessThan(100 + gap);
      }
    }
  });

  it('still points the right way between overlapping shapes', () => {
    const over = shape('B', 60, 20, 100, 60);
    const g = resolveLine(line(to('A'), to('B')), among(A, over));
    expect(g.tb.x).toBeGreaterThan(0);
    expect(dist(g.a, g.b)).toBeGreaterThan(5);
  });
});

describe('routes', () => {
  it('bows sideways by the bend, to the right of the direction of travel', () => {
    const g = resolveLine(line(null, null, { pts: [0, 0, 200, 0], bend: 40 }), nothing);
    expectAt(g.label, 100, 40, 1);
    expect(g.d).toMatch(/^M0 0 Q100 80 200 0$/);
  });

  it('finds the bend that brings the curve under the pointer', () => {
    const over = shape('B', 300, 200, 100, 60);
    const l = line(to('A'), to('B', 0, 0.5));
    for (const pt of [{ x: 180, y: 60 }, { x: 120, y: 220 }]) {
      const g = resolveLine({ ...l, bend: bendTo(l, pt, among(A, over)) }, among(A, over));
      const straight = resolveLine(l, among(A, over));
      expect(distanceTo(pt, g.points, false)).toBeLessThan(distanceTo(pt, straight.points, false) * 0.25);
    }
    expect(bendTo(line(null, null, { pts: [0, 0, 200, 0] }), { x: 100, y: 35 }, nothing)).toBe(35);
  });

  it.each(ROUTINGS)('tells apart two lines between the same pair (%s)', (routing) => {
    const [a, b] = [shape('A', 0, 0, 100, 100), shape('B', 300, 0, 100, 100)];
    const there = resolveLine(line(to('A'), to('B'), { routing, bend: 20 }), among(a, b));
    const back = resolveLine(line(to('B'), to('A'), { routing, bend: 20 }), among(a, b));
    expect(dist(there.label, back.label)).toBeGreaterThan(30);
    for (const p of there.points) expect(distanceTo(p, back.points, false)).toBeGreaterThan(15);
  });

  it('passes through every stored point', () => {
    const pts = [0, 0, 80, 120, 200, -40, 300, 60];
    for (const routing of ['curve', 'straight'] as const) {
      const g = resolveLine(line(null, null, { routing, pts }), nothing);
      for (let i = 0; i < pts.length; i += 2) expect(distanceTo({ x: pts[i], y: pts[i + 1] }, g.points, false)).toBeLessThan(0.01);
    }
  });

  it('loops outside a shape that points to itself', () => {
    for (const routing of ROUTINGS) {
      for (const [s, e] of [[to('A'), to('A')], [to('A', 1, 0.5), to('A')], [to('A', 0, 0.5), to('A', 1, 0.5)], [to('A', 0.5, 0), to('A', 0.5, 1)], [to('A', 1, 0.5), to('A', 1, 0.5)]]) {
        const g = resolveLine(line(s, e, { routing }), among(A));
        expect(g.points.length).toBeGreaterThan(3);
        for (const p of g.points) expect(inPolygon(p, outline(A))).toBe(false);
      }
    }
  });

  it('puts the label where it was moved to', () => {
    const at = (labelAt: number) => resolveLine(line(null, null, { labelAt }), nothing).label.x;
    expect([at(0), at(0.25), at(1)]).toEqual([0, 25, 100]);
  });

  it('gives a zero-length line an end and a direction', () => {
    const g = resolveLine(line(null, null, { pts: [0, 0, 0, 0], x: 5, y: 6 }), nothing);
    expect(g.a).toEqual({ x: 5, y: 6 });
    expect(Math.hypot(g.tb.x, g.tb.y)).toBe(1);
    expect(g.d).toBe('M5 6 L5 6');
  });

  it('returns the same object until something moves', () => {
    const l = line(to('A'), to('B'));
    expect(resolveLine(l, among(A, B))).toBe(resolveLine(l, among(A, B)));
    expect(resolveLine(l, among(A, { ...B, x: 340 }))).not.toEqual(resolveLine(l, among(A, B)));
  });
});

/* ------------------------------------------------------------ random boards */

const CONVEX: ShapeKind[] = ['rect', 'round', 'ellipse', 'diamond', 'triangle', 'hexagon', 'cylinder'];
const KINDS: ShapeKind[] = [...CONVEX, 'star', 'heart', 'cloud'];
const between = (r: Rng, lo: number, hi: number) => lo + r() * (hi - lo);
const pickOne = <T,>(r: Rng, list: readonly T[]): T => list[Math.floor(r() * list.length)];

/** With `apart`, two convex shapes that never touch, joined by a two-point line. */
function randomBoard(r: Rng, apart = false): { a: ShapeEl; b: ShapeEl; l: LineEl } {
  const box = (id: string, x: number, y: number) =>
    shape(id, x, y, between(r, 30, 200), between(r, 30, 160), pickOne(r, apart ? CONVEX : KINDS), r() < 0.4 ? between(r, -3, 3) : 0);
  const a = box('A', 0, 0);
  const way = r() * 6.28;
  const far = apart ? between(r, 330, 700) : between(r, 0, 400);
  const b = box('B', Math.cos(way) * far, Math.sin(way) * far);
  const end = (el: ShapeEl): Binding | null => {
    const k = r();
    return k < 0.45 ? to(el.id) : k < 0.85 ? bindingAt(el, { x: el.x + between(r, -0.2, 1.2) * el.w, y: el.y + between(r, -0.2, 1.2) * el.h }) : apart ? to(el.id) : null;
  };
  const n = apart || r() < 0.7 ? 2 : 3;
  const l = line(end(a), end(r() < 0.1 && !apart ? a : b), {
    routing: pickOne(r, ROUTINGS), bend: r() < 0.5 ? 0 : between(r, -80, 80), labelAt: r(), x: between(r, -50, 50), y: between(r, -50, 50),
    pts: Array.from({ length: n * 2 }, () => between(r, -300, 300)),
  });
  return { a, b, l };
}

const numbers = (g: LineGeom) => [g.a, g.b, g.label, g.ta, g.tb, ...g.points].flatMap((p) => [p.x, p.y]);

describe('any board', () => {
  it('always gives finite, consistent geometry', () => {
    for (let i = 0; i < 1500; i++) {
      const { a, b, l } = randomBoard(rng(i));
      const g = resolveLine(l, among(a, b));
      expect(numbers(g).every(Number.isFinite), `seed ${i}`).toBe(true);
      expect(g.d).not.toMatch(/NaN|Infinity|undefined/);
      expect(g.points[0]).toEqual(g.a);
      expect(g.points[g.points.length - 1]).toEqual(g.b);
      expect(Math.hypot(g.ta.x, g.ta.y)).toBeCloseTo(1);
      expect(Math.hypot(g.tb.x, g.tb.y)).toBeCloseTo(1);
    }
  });

  it('survives shapes without a size', () => {
    for (const kind of KINDS) for (const routing of ROUTINGS) {
      const flat = shape('A', 5, 5, 0, 0, kind);
      for (const l of [line(to('A'), to('B'), { routing }), line(to('A'), to('A'), { routing }), line(to('B'), bindingAt(flat, { x: 9, y: 9 }), { routing })]) {
        expect(numbers(resolveLine(l, among(flat, B))).every(Number.isFinite)).toBe(true);
      }
    }
  });

  it('runs the mirrored way on a mirrored board', () => {
    for (let i = 0; i < 800; i++) {
      const { a, b, l } = randomBoard(rng(5000 + i));
      const g = resolveLine(l, among(a, b));
      const m = resolveLine(mirrorEl(l), among(mirrorEl(a), mirrorEl(b)));
      const off = Math.max(dist(m.a, { x: -g.a.x, y: g.a.y }), dist(m.b, { x: -g.b.x, y: g.b.y }), dist(m.label, { x: -g.label.x, y: g.label.y }));
      expect(off, `seed ${5000 + i}, ${l.routing}`).toBeLessThan(0.01);
    }
  });

  it('keeps elbows at right angles and out of both shapes', () => {
    let checked = 0;
    for (let i = 0; i < 600; i++) {
      const { a, b, l } = randomBoard(rng(9000 + i), true);
      const elbow = { ...l, routing: 'elbow' as const };
      const { pts } = bakeLine(elbow, among(a, b));
      for (let k = 0; k + 3 < pts.length; k += 2) {
        const [dx, dy] = [Math.abs(pts[k + 2] - pts[k]), Math.abs(pts[k + 3] - pts[k + 1])];
        expect(Math.min(dx, dy), `seed ${9000 + i}`).toBeLessThan(0.02);
      }
      for (const p of resolveLine(elbow, among(a, b)).points) {
        expect(inPolygon(p, outline(a)) || inPolygon(p, outline(b)), `seed ${9000 + i}`).toBe(false);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(2000);
  });
});

describe('bakeLine', () => {
  it('keeps the drawn line in place once the shapes are gone', () => {
    for (let i = 0; i < 500; i++) {
      const { a, b, l } = randomBoard(rng(12_000 + i));
      const before = resolveLine(l, among(a, b));
      const baked = bakeLine(l, among(a, b));
      const after = resolveLine({ ...baked, start: null, end: null }, nothing);
      expect(dist(before.a, after.a), `seed ${12_000 + i}`).toBeLessThan(0.01);
      expect(dist(before.b, after.b), `seed ${12_000 + i}`).toBeLessThan(0.01);
      const reach = Math.max(60, elBox(l, among(a, b)).w, elBox(l, among(a, b)).h);
      for (const p of after.points) expect(distanceTo(p, before.points, false), `seed ${12_000 + i}, ${l.routing}`).toBeLessThan(reach * 0.12);
    }
  });

  it('keeps the bow when only one of the shapes goes', () => {
    const over = shape('B', 300, 120, 100, 60);
    for (const bend of [60, -90]) {
      const l = line(to('A'), to('B'), { bend });
      const before = resolveLine(l, among(A, over));
      const after = resolveLine({ ...bakeLine(l, among(A, over), (id) => id === 'B'), end: null }, among(A));
      for (const p of after.points) expect(distanceTo(p, before.points, false)).toBeLessThan(4);
    }
  });

  it('writes origin and size, and leaves the bindings to the caller', () => {
    const baked = bakeLine(line(to('A'), to('B')), among(A, B));
    expect(baked).toMatchObject({ x: 107, y: 30, w: 184, h: 0, pts: [0, 0, 184, 0], start: to('A'), end: to('B') });
  });

  it('does not touch a line without live bindings', () => {
    const l = line(to('gone'), null);
    expect(bakeLine(l, nothing)).toBe(l);
  });
});

describe('bindings', () => {
  it('snaps to the middle, or to the nearest point of the outline', () => {
    expect(bindingAt(A, { x: 60, y: 25 })).toEqual(to('A'));
    expect(bindingAt(A, { x: 96, y: 15 })).toEqual(to('A', 1, 0.25));
    expect(bindingAt(A, { x: 50, y: -40 })).toEqual(to('A', 0.5, 0));
  });

  it('stays on the outline of round, slanted and rotated shapes', () => {
    for (const kind of KINDS) {
      const el = shape('S', 40, 20, 140, 90, kind, 0.7);
      for (let i = 0; i < 24; i++) {
        const p = { x: 110 + Math.cos(i) * 130, y: 65 + Math.sin(i) * 130 };
        const { fx, fy } = bindingAt(el, p);
        const q = rotate({ x: el.x + fx * el.w, y: el.y + fy * el.h }, center(el), el.angle);
        expect(distanceTo(q, outline(el), true)).toBeLessThan(1e-6);
        expect(dist(p, q)).toBeCloseTo(distanceTo(p, outline(el), true), 6);
      }
    }
  });

  it('offers the four side middles, turned with the element', () => {
    expect(portPoints(A)).toEqual([{ x: 50, y: 0 }, { x: 100, y: 30 }, { x: 50, y: 60 }, { x: 0, y: 30 }]);
    const [top] = portPoints(shape('A', 0, 0, 100, 60, 'rect', Math.PI / 2));
    expectAt(top, 80, 30);
  });
});
