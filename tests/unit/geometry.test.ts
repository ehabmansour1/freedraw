import { describe, expect, it } from 'vitest';
import type { Resolve } from '@/engine/connect';
import {
  boundsOf, boxContains, boxHit, center, distanceTo, elBox, hitEl, inPolygon, lassoContains, outline, pointsBox, resample, rotate, segmentHitsEl,
  shapeOutline, unionBox,
} from '@/engine/geometry';
import { bi, DEFAULT_STYLE } from '@/engine/theme';
import type { FrameEl, ImageEl, LineEl, NoteEl, PenEl, PenMode, Pt, ShapeEl, ShapeKind, TextEl } from '@/engine/types';

const base = { ...DEFAULT_STYLE, id: 'e', x: 0, y: 0, w: 200, h: 100, angle: 0, seed: 1, groups: [], frame: null, locked: false, link: null, z: 'a0', version: 1, nonce: 1, updated: 0, deleted: false };
const words = { font: 'hand', fontSize: 20, align: 'center' } as const;
const shape = (o: Partial<ShapeEl> = {}): ShapeEl => ({ ...base, ...words, type: 'shape', kind: 'rect', title: bi(), body: bi(), status: null, badge: null, ...o });
const note = (o: Partial<NoteEl> = {}): NoteEl => ({ ...base, ...words, type: 'note', title: bi(), body: bi(), tag: '', status: null, ...o });
const text = (o: Partial<TextEl> = {}): TextEl => ({ ...base, ...words, type: 'text', text: bi('مرحبا'), autoWidth: true, underline: false, ...o });
const pen = (pts: number[], mode: PenMode = 'pen', o: Partial<PenEl> = {}): PenEl => ({ ...base, type: 'pen', mode, pts, strokeWidth: 4, ...o });
const frame = (o: Partial<FrameEl> = {}): FrameEl => ({ ...base, type: 'frame', title: bi('مرحلة أولى', 'First stage'), w: 600, h: 300, ...o });
const image = (o: Partial<ImageEl> = {}): ImageEl => ({ ...base, type: 'image', fileId: 'f', alt: bi(), ...o });
const line = (o: Partial<LineEl> = {}): LineEl => ({
  ...base, type: 'line', pts: [0, 0, 300, 0], kind: 'flow', routing: 'curve', bend: 0, startHead: 'none', endHead: 'arrow', start: null, end: null, label: bi(), labelAt: 0.5, fontSize: 16, ...o,
});
const KINDS: ShapeKind[] = ['rect', 'round', 'ellipse', 'diamond', 'triangle', 'parallelogram', 'hexagon', 'cylinder', 'document', 'cloud', 'star', 'heart', 'speech'];

describe('boxes', () => {
  const box = { x: 10, y: 10, w: 100, h: 50 };

  it('finds overlaps with boxes and points, edges included', () => {
    expect(boxHit(box, { x: 100, y: 50, w: 100, h: 100 })).toBe(true);
    expect(boxHit(box, { x: 111, y: 10, w: 10, h: 10 })).toBe(false);
    expect(boxHit(box, { x: 110, y: 60 })).toBe(true);
    expect(boxHit(box, { x: 9, y: 20 })).toBe(false);
  });

  it('knows what lies completely inside', () => {
    expect(boxContains(box, { x: 10, y: 10, w: 100, h: 50 })).toBe(true);
    expect(boxContains(box, { x: 50, y: 20, w: 70, h: 10 })).toBe(false);
    expect(boxContains(box, { x: 50, y: 20 })).toBe(true);
  });

  it('joins boxes', () => {
    expect(unionBox(box, { x: -10, y: 30, w: 5, h: 100 }, { x: 0, y: 0, w: 1, h: 1 })).toEqual({ x: -10, y: 0, w: 120, h: 130 });
    expect(boundsOf([])).toBeNull();
    expect(boundsOf([shape(), shape({ x: 300, y: -20 })])).toEqual({ x: 0, y: -20, w: 500, h: 120 });
  });

  it('turns clockwise on screen', () => {
    const p = rotate({ x: 10, y: 0 }, { x: 0, y: 0 }, Math.PI / 2);
    expect(p.x).toBeCloseTo(0);
    expect(p.y).toBeCloseTo(10);
  });
});

describe('outline', () => {
  it.each(KINDS)('fills its box, clockwise: %s', (kind) => {
    const pts = shapeOutline(kind, 200, 120);
    const b = pointsBox(pts);
    expect(b.x).toBeCloseTo(0, 0);
    expect(b.y).toBeCloseTo(0, 0);
    expect(b.w).toBeCloseTo(200, -0.5);
    expect(b.h).toBeCloseTo(120, -0.5);
    const area = pts.reduce((s, p, i) => {
      const q = pts[(i + 1) % pts.length];
      return s + p.x * q.y - q.x * p.y;
    }, 0);
    expect(area).toBeGreaterThan(0);
  });

  it('follows rotation, and so does the bounding box', () => {
    const el = shape({ angle: Math.PI / 2 });
    const b = pointsBox(outline(el));
    const e = elBox(el);
    for (const k of ['x', 'y', 'w', 'h'] as const) expect(e[k]).toBeCloseTo(b[k]);
    expect(e.w).toBeCloseTo(100);
    expect(center(e)).toEqual(center(el));
  });

  it('includes bow, arrowheads and label of a line', () => {
    const b = elBox(line({ bend: 50 }));
    expect(b.y + b.h).toBeGreaterThan(50);
    expect(b.y).toBeLessThan(-5);
    const named = elBox(line({ label: bi('موافق على الطلب بعد المراجعة') }));
    expect(named.h).toBeGreaterThan(25);
    const target = shape({ id: 't', x: 1000, y: 0 });
    const resolve: Resolve = (id) => (id === 't' ? target : undefined);
    const bound = line({ end: { id: 't', fx: 0.5, fy: 0.5 } });
    expect(elBox(bound, resolve).w).toBeGreaterThan(900);
    expect(elBox(bound).w).toBeLessThan(330);
  });

  it('spreads points evenly', () => {
    const pts = resample([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 30 }], 5);
    expect(pts).toEqual([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 10, y: 20 }, { x: 10, y: 30 }]);
    expect(resample([{ x: 3, y: 4 }], 3)).toEqual([{ x: 3, y: 4 }, { x: 3, y: 4 }, { x: 3, y: 4 }]);
  });
});

describe('hitEl', () => {
  const mid = { x: 100, y: 50 };

  it('hits an empty shape on its outline only', () => {
    expect(hitEl(shape(), mid, 6)).toBe(false);
    expect(hitEl(shape(), { x: 100, y: 4 }, 6)).toBe(true);
    expect(hitEl(shape(), { x: 100, y: -4 }, 6)).toBe(true);
    expect(hitEl(shape(), { x: 100, y: -9 }, 6)).toBe(false);
  });

  it('hits a filled shape, or one with a status, anywhere inside', () => {
    expect(hitEl(shape({ fillStyle: 'hachure' }), mid, 0)).toBe(true);
    expect(hitEl(shape({ status: 'ready' }), mid, 0)).toBe(true);
    expect(hitEl(shape({ status: 'plain', fillStyle: 'hachure' }), mid, 0)).toBe(false);
  });

  it('hits the text of an empty shape, but not the paper around it', () => {
    const el = shape({ title: bi('مراجعة') });
    expect(hitEl(el, mid, 2)).toBe(true);
    expect(hitEl(el, { x: 20, y: 80 }, 2)).toBe(false);
  });

  it('follows the real shape, not its box', () => {
    const corner = { x: 6, y: 6 };
    expect(hitEl(shape({ fillStyle: 'solid' }), corner, 2)).toBe(true);
    for (const kind of ['ellipse', 'diamond', 'triangle', 'heart', 'star'] as const) {
      expect(hitEl(shape({ kind, fillStyle: 'solid' }), corner, 2), kind).toBe(false);
      expect(hitEl(shape({ kind, fillStyle: 'solid' }), mid, 0), kind).toBe(true);
    }
  });

  it('follows rotation', () => {
    const el = shape({ fillStyle: 'solid', angle: Math.PI / 2 });
    expect(hitEl(el, { x: 100, y: 140 }, 2)).toBe(true);
    expect(hitEl(el, { x: 190, y: 50 }, 2)).toBe(false);
    const stroke = pen([0, 50, 0.5, 200, 50, 0.5], 'pen', { angle: Math.PI / 2 });
    expect(hitEl(stroke, { x: 100, y: 145 }, 2)).toBe(true);
    expect(hitEl(stroke, { x: 190, y: 50 }, 2)).toBe(false);
  });

  it('hits notes, text and pictures anywhere', () => {
    for (const el of [note(), text(), image()]) {
      expect(hitEl(el, mid, 0)).toBe(true);
      expect(hitEl(el, { x: 230, y: 50 }, 6)).toBe(false);
    }
  });

  it('hits ink by its real width', () => {
    const pts = [0, 0, 0.5, 100, 50, 0.5, 200, 0, 0.5];
    expect(hitEl(pen(pts), { x: 50, y: 26 }, 4)).toBe(true);
    expect(hitEl(pen(pts), { x: 100, y: 0 }, 4)).toBe(false);
    expect(hitEl(pen(pts, 'marker'), { x: 100, y: 58 }, 0)).toBe(true);
    expect(hitEl(pen(pts), { x: 100, y: 58 }, 0)).toBe(false);
    expect(hitEl(pen([0, 0, 0.5], 'pen', { x: 5, y: 5, w: 0, h: 0 }), { x: 6, y: 6 }, 2)).toBe(true);
  });

  it('hits a frame on its border and title, never in the middle', () => {
    const el = frame({ fillStyle: 'solid' });
    expect(hitEl(el, { x: 300, y: 150 }, 6)).toBe(false);
    expect(hitEl(el, { x: 598, y: 150 }, 6)).toBe(true);
    expect(hitEl(el, { x: 540, y: 22 }, 0)).toBe(true);
    expect(hitEl(el, { x: 60, y: 22 }, 0)).toBe(true);
    expect(hitEl(el, { x: 300, y: 22 }, 0)).toBe(false);
  });

  it('hits lines where they are drawn, label included', () => {
    const el = line({ bend: 60 });
    expect(hitEl(el, { x: 150, y: 60 }, 3)).toBe(true);
    expect(hitEl(el, { x: 150, y: 0 }, 3)).toBe(false);
    expect(hitEl(line({ label: bi('إرجاع') }), { x: 160, y: 9 }, 1)).toBe(true);
    expect(hitEl(line(), { x: 160, y: 9 }, 1)).toBe(false);
  });
});

describe('eraser', () => {
  it('catches what a fast movement crosses', () => {
    const across = (el: Parameters<typeof segmentHitsEl>[2]) => segmentHitsEl({ x: 100, y: -300 }, { x: 100, y: 300 }, el, 4);
    for (const el of [shape(), shape({ kind: 'ellipse' }), note(), pen([0, 50, 0.5, 200, 50, 0.5]), line(), frame()]) expect(across(el), el.type).toBe(true);
    expect(across(shape({ x: 200 }))).toBe(false);
    expect(across(shape({ angle: 0.3 }))).toBe(true);
  });

  it('spares an empty shape when it moves inside it', () => {
    const [a, b]: Pt[] = [{ x: 60, y: 40 }, { x: 140, y: 60 }];
    expect(segmentHitsEl(a, b, shape(), 4)).toBe(false);
    expect(segmentHitsEl(a, b, shape({ fillStyle: 'dots' }), 4)).toBe(true);
    expect(segmentHitsEl({ x: 200, y: 100 }, { x: 400, y: 200 }, frame(), 4)).toBe(false);
  });
});

describe('lasso', () => {
  const loop = (x: number, y: number, r: number): Pt[] => Array.from({ length: 24 }, (_, i) => ({ x: x + Math.cos((i / 24) * 6.283) * r, y: y + Math.sin((i / 24) * 6.283) * r }));

  it('takes what it surrounds and leaves what it only touches', () => {
    expect(lassoContains(loop(100, 50, 140), shape())).toBe(true);
    expect(lassoContains(loop(0, 50, 100), shape())).toBe(false);
    expect(lassoContains(loop(100, 50, 30), shape({ fillStyle: 'solid' }))).toBe(false);
    expect(lassoContains(loop(100, 25, 140), pen([0, 0, 0.5, 100, 50, 0.5, 200, 0, 0.5]))).toBe(true);
    expect(lassoContains(loop(150, 0, 170), line())).toBe(true);
  });

  it('forgives a cut corner', () => {
    const cut = [{ x: -10, y: -10 }, { x: 185, y: -10 }, { x: 210, y: 15 }, { x: 210, y: 110 }, { x: -10, y: 110 }];
    expect(inPolygon({ x: 200, y: 0 }, cut)).toBe(false);
    expect(lassoContains(cut, shape())).toBe(true);
  });

  it('needs an area', () => {
    expect(lassoContains([{ x: 0, y: 0 }, { x: 10, y: 10 }], shape())).toBe(false);
  });
});

it('measures the distance to a path', () => {
  const pts = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }];
  expect(distanceTo({ x: 5, y: 3 }, pts, false)).toBe(3);
  expect(distanceTo({ x: 0, y: 10 }, pts, false)).toBe(10);
  expect(distanceTo({ x: 0, y: 10 }, pts, true)).toBeCloseTo(Math.SQRT1_2 * 10);
});
