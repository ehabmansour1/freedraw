import { describe, expect, it } from 'vitest';
import { nearestOnPath, pointsBox, resample, rotate, shapeOutline } from '@/engine/geometry';
import { recognize, streamline, type Recognized } from '@/engine/simplify';
import { rng, type Rng } from '@/engine/sketch';
import type { Pt, ShapeKind } from '@/engine/types';

/* ------------------------------------------------------- an unsteady hand */

const between = (r: Rng, lo: number, hi: number) => lo + r() * (hi - lo);
const flat = (pts: Pt[]) => pts.flatMap((p) => [p.x, p.y, 0.5]);
const unflat = (v: number[]): Pt[] => Array.from({ length: v.length / 3 }, (_, i) => ({ x: v[i * 3], y: v[i * 3 + 1] }));
const length = (pts: Pt[]) => pts.reduce((s, p, i) => (i ? s + Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y) : 0), 0);

/** Slow drift plus fine tremor, corners rounded by speed, and uneven sampling. */
function byHand(r: Rng, path: Pt[], shake = 1): Pt[] {
  const box = pointsBox(path);
  const size = Math.hypot(box.w, box.h);
  const drift = size * between(r, 0.004, 0.022) * shake;
  const waves = Array.from({ length: 4 }, () => ({ f: between(r, 1, 7), p: r() * 7, ax: between(r, -1, 1), ay: between(r, -1, 1) }));
  let pts = resample(path, Math.round(between(r, 45, 180)));
  for (let k = Math.round(between(r, 0, 5)); k > 0; k--) {
    pts = pts.map((p, i) => {
      const a = pts[i - 1] ?? p;
      const b = pts[i + 1] ?? p;
      return { x: (a.x + 2 * p.x + b.x) / 4, y: (a.y + 2 * p.y + b.y) / 4 };
    });
  }
  const n = pts.length;
  return pts
    .map((p, i) => {
      const t = i / n;
      const sum = waves.reduce((s, w) => ({ x: s.x + w.ax * Math.sin(t * w.f * 6.28 + w.p), y: s.y + w.ay * Math.sin(t * w.f * 6.28 + w.p + 1) }), { x: 0, y: 0 });
      return { x: p.x + sum.x * drift + between(r, -0.6, 0.6), y: p.y + sum.y * drift + between(r, -0.6, 0.6) };
    })
    .filter((_, i) => i === 0 || i === n - 1 || r() > 0.15);
}

/** A closed outline drawn from anywhere, either way round, never closing exactly. */
function drawn(r: Rng, kind: ShapeKind, tilt = 0): { pts: Pt[]; w: number; h: number; angle: number } {
  const w = between(r, 60, 420);
  const h = Math.min(420, Math.max(50, w * between(r, 0.5, 1.8)));
  const angle = tilt || between(r, -0.09, 0.09);
  let ring = resample(shapeOutline(kind, w, h), 240, true);
  // People start at a corner more often than in the middle of a side.
  const from = Math.floor(r() * 240);
  ring = [...ring.slice(from), ...ring.slice(0, from)];
  if (r() < 0.5) ring.reverse();
  const end = Math.round(between(r, -12, 10));
  const open = end < 0 ? ring.slice(0, end) : [...ring, ...ring.slice(0, end)];
  const squash = between(r, -0.08, 0.08);
  const at = { x: between(r, -500, 500), y: between(r, -500, 500) };
  const pts = open.map((p) => rotate({ x: p.x + p.y * squash + at.x, y: p.y + at.y }, { x: at.x + w / 2, y: at.y + h / 2 }, angle));
  return { pts: byHand(r, pts), w, h, angle };
}

function arrowStroke(r: Rng): { pts: Pt[]; a: Pt; b: Pt } {
  const len = between(r, 60, 450);
  const barb = Math.min(60, Math.max(14, len * between(r, 0.12, 0.35)));
  const dir = r() * 6.28;
  const bow = between(r, -0.06, 0.06) * len;
  const at = (x: number, y: number) => rotate({ x, y }, { x: 0, y: 0 }, dir);
  const shaft = Array.from({ length: 20 }, (_, i) => at((i / 19) * len, 4 * bow * (i / 19) * (1 - i / 19)));
  const tip = at(len, 0);
  const wing = (s: number) => {
    const a = between(r, 0.4, 0.85);
    const l = barb * between(r, 0.8, 1.2);
    return at(len - Math.cos(a) * l, s * Math.sin(a) * l);
  };
  const s = r() < 0.5 ? 1 : -1;
  const plan = Math.floor(r() * 3);
  const head = plan === 0 ? [wing(s), tip, wing(-s)] : plan === 1 ? [wing(s), wing(-s)] : [wing(s), wing(-s), tip];
  return { pts: byHand(r, [...shaft, ...head], 0.6), a: shaft[0], b: tip };
}

/** Five crossing lines, the way most people draw a star. */
function pentagram(r: Rng): Pt[] {
  const size = between(r, 40, 200);
  const turn = between(r, -0.12, 0.12);
  const from = Math.floor(r() * 5);
  const pts = Array.from({ length: 6 }, (_, i) => {
    const a = -Math.PI / 2 + turn + ((from + i) * 2 * Math.PI * 2) / 5;
    const l = size * between(r, 0.92, 1.08);
    return { x: Math.cos(a) * l, y: Math.sin(a) * l };
  });
  return byHand(r, pts);
}

/* -------------------------------------------------- writing and scribbles */

function spline(points: Pt[]): Pt[] {
  const at = (i: number) => points[Math.min(points.length - 1, Math.max(0, i))];
  return points.slice(1).flatMap((_, i) =>
    Array.from({ length: 12 }, (__, k) => {
      const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
      const t = k / 12;
      const mix = (p: number, q: number, s: number, u: number) => q + 0.5 * t * (s - p + t * (2 * p - 5 * q + 4 * s - u + t * (3 * (q - s) + u - p)));
      return { x: mix(a.x, b.x, c.x, d.x), y: mix(a.y, b.y, c.y, d.y) };
    }));
}

/** Letters and digits as they are written in one stroke, on a grid of ten units. */
const GLYPHS: Record<string, number[]> = {
  '2': [1, 3, 4, 0, 8, 3, 5, 7, 0, 10, 9, 10], '3': [1, 1, 6, 0, 7, 3, 3, 5, 8, 7, 5, 10, 0, 9], '5': [8, 0, 2, 0, 1, 4, 6, 4, 8, 7, 5, 10, 0, 9],
  '6': [7, 0, 2, 4, 1, 8, 5, 10, 8, 7, 5, 5, 2, 7], '7': [0, 0, 8, 0, 3, 10], '8': [6, 1, 2, 1, 2, 4, 7, 7, 5, 10, 1, 8, 4, 5, 7, 2, 6, 1],
  '9': [7, 2, 3, 0, 1, 3, 4, 5, 7, 2, 7, 6, 5, 10], S: [8, 1, 3, 0, 2, 4, 7, 6, 6, 10, 0, 9], Z: [0, 0, 8, 0, 0, 10, 9, 10], N: [0, 10, 0, 0, 8, 10, 8, 0],
  M: [0, 10, 1, 0, 5, 7, 9, 0, 10, 10], W: [0, 0, 3, 10, 5, 3, 7, 10, 10, 0], V: [0, 0, 4, 10, 8, 0], U: [0, 0, 1, 8, 5, 10, 8, 7, 8, 0], C: [8, 2, 4, 0, 0, 5, 4, 10, 8, 8],
  L: [0, 0, 0, 10, 7, 10], J: [6, 0, 6, 8, 3, 10, 0, 8], a: [7, 4, 3, 3, 1, 7, 4, 9, 7, 5, 7, 9, 9, 10], e: [1, 6, 7, 6, 5, 2, 1, 5, 3, 10, 8, 9], b: [1, 0, 1, 10, 6, 9, 6, 5, 1, 6],
  h: [1, 0, 1, 10, 3, 5, 6, 5, 7, 10], l: [0, 8, 5, 3, 4, 0, 2, 4, 3, 10, 7, 8], tick: [0, 6, 3, 10, 10, 0], question: [1, 2, 4, 0, 7, 3, 4, 6, 4, 9],
  lam: [7, 0, 7, 9, 3, 10, 0, 7], ain: [7, 1, 3, 0, 2, 3, 6, 4, 1, 7, 3, 11, 9, 11], hah: [1, 3, 8, 2, 2, 6, 2, 11, 9, 11], dal: [3, 0, 6, 5, 6, 8, 0, 8], waw: [6, 4, 3, 2, 2, 5, 6, 5, 6, 8, 1, 12],
  noon: [9, 2, 9, 7, 5, 10, 1, 7, 1, 3], seen: [14, 3, 13, 6, 12, 3, 11, 6, 9, 3, 9, 8, 5, 11, 1, 8, 1, 5], meem: [8, 4, 5, 2, 4, 5, 7, 6, 3, 6, 2, 8, 2, 14], kaf: [9, 0, 2, 4, 8, 7, 7, 9, 0, 9],
  yeh: [8, 2, 4, 1, 4, 5, 8, 7, 5, 11, 0, 9, 0, 6], lamAlef: [9, 0, 4, 9, 1, 10, 2, 6, 5, 9, 1, 0], reh: [6, 0, 6, 5, 0, 9], sad: [9, 5, 12, 2, 15, 4, 12, 6, 8, 6, 8, 3, 8, 9, 4, 11, 0, 7],
};

const glyph = (r: Rng, spec: number[]): Pt[] => {
  const [sx, sy, lean] = [between(r, 5, 22), between(r, 5, 22), between(r, -0.25, 0.25)];
  const pts = Array.from({ length: spec.length / 2 }, (_, i) => {
    const x = spec[i * 2] + between(r, -0.5, 0.5);
    const y = spec[i * 2 + 1] + between(r, -0.5, 0.5);
    return { x: (x + y * lean) * sx, y: y * sy };
  });
  return byHand(r, spline(pts), 0.6);
};

const WRITING: Record<string, (r: Rng) => Pt[]> = {
  glyphs: (r) => glyph(r, Object.values(GLYPHS)[Math.floor(r() * Object.keys(GLYPHS).length)]),
  /** Joined letters: a few glyphs one after the other, right to left. */
  words: (r) => {
    let x = 0;
    const names = Object.keys(GLYPHS);
    const pts = Array.from({ length: Math.round(between(r, 2, 5)) }, () => {
      const spec = GLYPHS[names[Math.floor(r() * names.length)]];
      x -= between(r, 9, 13);
      return Array.from({ length: spec.length / 2 }, (_, i) => ({ x: (x + spec[i * 2]) * 9, y: spec[i * 2 + 1] * 9 }));
    }).flat();
    return byHand(r, spline(pts), 0.6);
  },
  /** eeee, lll: loops that travel. */
  loops: (r) => {
    const [n, step, rx, ry] = [between(r, 2, 7), between(r, 8, 40), between(r, 10, 40), between(r, 12, 50)];
    return byHand(r, Array.from({ length: 200 }, (_, i) => {
      const a = (i / 200) * n * 6.28;
      return { x: (a / 6.28) * step + Math.cos(a) * rx, y: Math.sin(a) * ry };
    }));
  },
  zigzag: (r) => {
    const n = Math.round(between(r, 3, 14));
    const [w, h] = [between(r, 40, 300), between(r, 30, 200)];
    return byHand(r, Array.from({ length: n + 1 }, (_, i) => ({ x: (i / n) * w * between(r, 0.8, 1.2), y: (i % 2 ? h : 0) * between(r, 0.7, 1.3) })));
  },
  spiral: (r) => {
    const [turns, size, start] = [between(r, 1.7, 5), between(r, 40, 200), between(r, 0, 0.35)];
    return byHand(r, Array.from({ length: 240 }, (_, i) => {
      const k = start + (1 - start) * (i / 240);
      const a = (i / 240) * turns * 6.28;
      return { x: Math.cos(a) * size * k, y: Math.sin(a) * size * k * 0.9 };
    }));
  },
  /** Closed on purpose, but no shape: blobs, clouds, puddles. */
  blobs: (r) => {
    const size = between(r, 40, 200);
    const waves = [2, 3, 4, 5, 6, 7].map((f) => ({ f, a: between(r, 0.06, 0.24) / Math.sqrt(f / 2), p: r() * 6.28 }));
    return byHand(r, Array.from({ length: 200 }, (_, i) => {
      const a = (i / 198) * 6.28;
      const k = size * waves.reduce((s, w) => s + w.a * Math.sin(w.f * a + w.p), 1);
      return { x: Math.cos(a) * k, y: Math.sin(a) * k };
    }));
  },
  /** Rubbing back and forth to fill an area. */
  scribble: (r) => {
    let p = { x: 0, y: 0 };
    let a = r() * 6.28;
    let bend = 0;
    return byHand(r, Array.from({ length: Math.round(between(r, 60, 260)) }, () => {
      bend = bend * 0.85 + between(r, -0.35, 0.35);
      a += bend;
      p = { x: p.x + Math.cos(a) * 6, y: p.y + Math.sin(a) * 6 };
      return p;
    }));
  },
};

/* ------------------------------------------------------------------- tests */

const RUNS = 250;
const iou = (a: { x: number; y: number; w: number; h: number }, b: typeof a) => {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  const both = Math.max(0, w) * Math.max(0, h);
  return both / (a.w * a.h + b.w * b.h - both);
};
const label = (g: Recognized | null) => (!g ? 'null' : g.kind === 'shape' ? g.shape : g.kind);

/** Share of variations that come back as `want`, and what the others became. */
function rate(seed: number, draw: (r: Rng) => Pt[], want: string): { share: number; others: Record<string, number> } {
  const others: Record<string, number> = {};
  let hits = 0;
  for (let i = 0; i < RUNS; i++) {
    const got = label(recognize(flat(draw(rng(seed * 100_000 + i)))));
    if (got === want) hits++;
    else others[got] = (others[got] ?? 0) + 1;
  }
  if (process.env.RATES) console.info(want.padEnd(10), ((hits / RUNS) * 100).toFixed(1) + '%', JSON.stringify(others));
  return { share: hits / RUNS, others };
}

describe('recognize', () => {
  const shapes: ShapeKind[] = ['rect', 'ellipse', 'diamond', 'triangle', 'star', 'heart'];
  it.each(shapes)('knows a hand-drawn %s', (kind) => {
    expect(rate(shapes.indexOf(kind) + 1, (r) => drawn(r, kind).pts, kind).share).toBeGreaterThan(0.95);
  });

  it('knows a star drawn as five crossing lines', () => {
    expect(rate(11, pentagram, 'star').share).toBeGreaterThan(0.95);
  });

  it('knows a line and a one-stroke arrow', () => {
    const line = (r: Rng) => {
      const a = { x: between(r, -200, 200), y: between(r, -200, 200) };
      const l = between(r, 40, 500);
      const dir = r() * 6.28;
      return byHand(r, [a, { x: a.x + Math.cos(dir) * l, y: a.y + Math.sin(dir) * l }], 0.6);
    };
    expect(rate(12, line, 'line').share).toBeGreaterThan(0.95);
    expect(rate(13, (r) => arrowStroke(r).pts, 'arrow').share).toBeGreaterThan(0.95);
  });

  it.each(Object.keys(WRITING))('leaves %s alone', (name) => {
    const { share } = rate(20 + Object.keys(WRITING).indexOf(name), WRITING[name], 'null');
    expect(1 - share).toBeLessThan(0.03);
  });

  it('puts the clean shape where it was drawn', () => {
    let sum = 0;
    let n = 0;
    for (let i = 0; i < 100; i++) {
      const { pts } = drawn(rng(900 + i), i % 2 ? 'rect' : 'ellipse');
      const got = recognize(flat(pts));
      if (got?.kind !== 'shape' || got.angle) continue;
      sum += iou(got.box, pointsBox(pts));
      n++;
    }
    expect(n).toBeGreaterThan(90);
    expect(sum / n).toBeGreaterThan(0.95);
  });

  it('keeps a clear tilt and drops a small one', () => {
    const tilted = recognize(flat(resample(shapeOutline('rect', 300, 120), 80, true).map((p) => rotate(p, { x: 150, y: 60 }, 0.4))));
    expect(tilted).toMatchObject({ kind: 'shape', shape: 'rect' });
    if (tilted?.kind === 'shape') {
      expect(tilted.angle).toBeCloseTo(0.4, 1);
      expect(tilted.box.w).toBeCloseTo(300, -1);
      expect(tilted.box.h).toBeCloseTo(120, -1);
    }
    const nearly = recognize(flat(resample(shapeOutline('rect', 300, 120), 80, true).map((p) => rotate(p, { x: 150, y: 60 }, 0.08))));
    expect(nearly).toMatchObject({ kind: 'shape', shape: 'rect', angle: 0 });
  });

  it('turns a triangle that points down upside down', () => {
    const down = resample([{ x: 0, y: 0 }, { x: 200, y: 0 }, { x: 100, y: 160 }], 90, true);
    const got = recognize(flat(down));
    expect(got).toMatchObject({ kind: 'shape', shape: 'triangle' });
    if (got?.kind === 'shape') {
      expect(Math.abs(got.angle)).toBeCloseTo(Math.PI);
      expect(iou(got.box, { x: 0, y: 0, w: 200, h: 160 })).toBeGreaterThan(0.93);
    }
  });

  it('returns the ends of an arrow in drawing order', () => {
    const { pts, a, b } = arrowStroke(rng(5));
    const got = recognize(flat(pts));
    expect(got?.kind).toBe('arrow');
    if (got?.kind === 'arrow') {
      expect(Math.hypot(got.a.x - a.x, got.a.y - a.y)).toBeLessThan(12);
      expect(Math.hypot(got.b.x - b.x, got.b.y - b.y)).toBeLessThan(12);
    }
  });

  it('ignores dots, dashes and empty input', () => {
    expect(recognize([])).toBeNull();
    expect(recognize([5, 5, 0.5])).toBeNull();
    expect(recognize([5, 5, 0.5, 5, 5, 0.5, 5, 5, 0.5])).toBeNull();
    expect(recognize([0, 0, 0.5, 6, 0, 0.5, 12, 1, 0.5])).toBeNull();
  });
});

describe('streamline', () => {
  const wave = Array.from({ length: 900 }, (_, i) => ({ x: i, y: Math.sin(i / 40) * 60 }));

  it('drops most points and stays within the tolerance', () => {
    const out = unflat(streamline(flat(wave), 0.4));
    expect(out.length).toBeLessThan(wave.length / 5);
    for (const p of wave) expect(nearestOnPath(p, out, false).d).toBeLessThan(0.5);
    expect(out[0]).toEqual({ x: 0, y: 0 });
    expect(out[out.length - 1].x).toBe(899);
  });

  it('never leaves long gaps, because strokes are drawn as curves through the points', () => {
    const out = unflat(streamline(flat(Array.from({ length: 400 }, (_, i) => ({ x: i, y: 0 })))));
    for (let i = 1; i < out.length; i++) expect(out[i].x - out[i - 1].x).toBeLessThanOrEqual(14);
  });

  it('keeps corners sharp', () => {
    const corner = [...Array.from({ length: 50 }, (_, i) => ({ x: i * 4, y: 0 })), ...Array.from({ length: 50 }, (_, i) => ({ x: 200, y: i * 4 }))];
    expect(nearestOnPath({ x: 200, y: 0 }, unflat(streamline(flat(corner))), false).d).toBeLessThan(0.01);
  });

  it('keeps changes of pressure on a straight stroke', () => {
    const pts = Array.from({ length: 101 }, (_, i) => [i * 3, 0, i < 50 ? 0.2 + i * 0.012 : 0.8 - (i - 50) * 0.012]).flat();
    const out = streamline(pts);
    const at = (x: number) => {
      const i = Array.from({ length: out.length / 3 }, (_, k) => k).findIndex((k) => out[k * 3] >= x);
      const [x0, p0, x1, p1] = [out[i * 3 - 3], out[i * 3 - 1], out[i * 3], out[i * 3 + 2]];
      return p0 + ((p1 - p0) * (x - x0)) / (x1 - x0);
    };
    for (const i of [10, 25, 50, 75, 90]) expect(at(i * 3)).toBeCloseTo(pts[i * 3 + 2], 1);
  });

  it('writes the speed of a mouse down as pressure, because the spacing is lost', () => {
    const drawn = (step: number, p = 0.5) => streamline(Array.from({ length: Math.ceil(400 / step) }, (_, i) => [i * step, 0, p]).flat());
    const middle = (out: number[]) => out[Math.floor(out.length / 6) * 3 + 2];
    expect(middle(drawn(1))).toBeGreaterThan(middle(drawn(3)) + 0.2);
    expect(middle(drawn(3))).toBeGreaterThan(middle(drawn(8)) + 0.2);
    // A pen that measures pressure is left alone.
    const real = streamline(Array.from({ length: 100 }, (_, i) => [i, 0, i % 2 ? 0.6 : 0.62]).flat());
    expect(middle(real)).toBeCloseTo(0.61);
  });

  it('never returns more than 2000 points', () => {
    const r = rng(3);
    const mess = Array.from({ length: 12_000 }, () => ({ x: r() * 4000, y: r() * 4000 }));
    const out = streamline(flat(mess));
    expect(out.length).toBeLessThanOrEqual(6000);
    expect(out.length % 3).toBe(0);
  });

  it('survives dots and repeated points', () => {
    expect(streamline([])).toEqual([]);
    expect(streamline([4, 5, 0.7])).toEqual([4, 5, 0.7]);
    expect(streamline([4, 5, 0.3, 4, 5, 0.7, 4, 5, 0.5])).toEqual([4, 5, 0.7]);
  });

  it('barely changes the length of a smooth stroke', () => {
    const ratio = length(unflat(streamline(flat(wave)))) / length(wave);
    expect(ratio).toBeGreaterThan(0.99);
    expect(ratio).toBeLessThanOrEqual(1);
  });
});
