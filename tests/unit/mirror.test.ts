import { describe, expect, it } from 'vitest';
import { mirrorCamera, mirrored, mirrorEl } from '@/engine/mirror';
import { bi, DEFAULT_STYLE } from '@/engine/theme';
import type { LineEl, NoteEl, PenEl } from '@/engine/types';

const base = { ...DEFAULT_STYLE, id: 'e', x: 40, y: 10, w: 200, h: 100, angle: 0.3, seed: 1, groups: [], frame: null, locked: false, link: null, z: 'a0', version: 1, nonce: 1, updated: 0, deleted: false };
const note: NoteEl = { ...base, type: 'note', title: bi('عنوان', 'Title'), body: bi(), tag: 'v1', font: 'hand', fontSize: 20, align: 'start', status: null };
const pen: PenEl = { ...base, type: 'pen', mode: 'reed', pts: [0, 0, 0.5, 200, 100, 0.7] };
const line: LineEl = {
  ...base, angle: 0, type: 'line', pts: [0, 0, -120, 80, 200, 30], kind: 'return', routing: 'curve', bend: 35, startHead: 'none', endHead: 'arrow',
  start: { id: 'a', fx: 1, fy: 0.25 }, end: null, label: bi('نعم'), labelAt: 0.3, fontSize: 16,
};

describe('mirrorEl', () => {
  it.each([note, pen, line])('gives the original back when applied twice ($type)', (el) => {
    expect(mirrorEl(mirrorEl(el))).toEqual(el);
  });

  it('flips the place but not the content of a box or a handwritten word', () => {
    expect(mirrorEl(note)).toEqual({ ...note, x: -240, angle: -0.3 });
    expect(mirrorEl(pen).pts).toBe(pen.pts);
  });

  it('flips the geometry of a line, its bend and its attachments', () => {
    expect(mirrorEl(line)).toMatchObject({ x: -40, pts: [0, 0, 120, 80, -200, 30], bend: -35, start: { id: 'a', fx: 0, fy: 0.25 }, end: null, labelAt: 0.3 });
  });

  it('never makes a negative zero, which would look like a change', () => {
    const flat = mirrorEl({ ...line, bend: 0, pts: [0, 0, 5, 5] });
    expect(Object.is(flat.bend, 0)).toBe(true);
    expect(Object.is(flat.pts[0], 0)).toBe(true);
    expect(Object.is(mirrorEl({ ...note, angle: 0 }).angle, 0)).toBe(true);
  });
});

it('remembers mirrored elements in both directions', () => {
  const m = mirrored(note);
  expect(mirrored(note)).toBe(m);
  expect(mirrored(m)).toBe(note);
});

it('keeps the same content on screen when the board flips', () => {
  const cam = { x: 100, y: 50, z: 2 };
  const flipped = mirrorCamera(cam, 800);
  // The world point at the left edge moves to the right edge.
  expect((-100 - flipped.x) * flipped.z).toBe(800);
  expect(mirrorCamera(flipped, 800)).toEqual(cam);
});
