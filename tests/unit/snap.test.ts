import { describe, expect, it } from 'vitest';
import type { El } from '@/engine/types';
import { makeEl } from '@/editor/actions';
import { snapBox, snapEdges, snapTargets } from '@/editor/snap';
import { createEditor } from '@/editor/store';

const box = (x: number, y: number, w = 100, h = 60) => ({ x, y, w, h });

describe('alignment', () => {
  it('meets the nearest edge or middle within reach, and nothing beyond it', () => {
    const still = [box(0, 0)];
    expect(snapBox(box(4, 200), still, 6)).toMatchObject({ dx: -4, dy: 0 });
    expect(snapBox(box(7, 200), still, 6)).toMatchObject({ dx: 0, dy: 0, guides: [] });
    // A narrower box meets the middle.
    expect(snapBox(box(33, 200, 40), still, 6).dx).toBe(-3);
  });

  it('draws guides from one box to the other', () => {
    const { guides } = snapBox(box(3, 200), [box(0, 0)], 6);
    expect(guides.map((g) => g.at).sort((a, b) => a - b)).toEqual([0, 50, 100]);
    expect(guides[0]).toMatchObject({ axis: 'x', from: 0, to: 260 });
  });
});

describe('equal gaps', () => {
  it('centres between two neighbours', () => {
    const s = snapBox(box(203, 0), [box(0, 0), box(400, 0)], 6);
    expect(s.dx).toBe(-3);
    expect(s.gaps.filter((g) => g.axis === 'x').map((g) => g.to - g.from)).toEqual([100, 100]);
  });

  it('repeats the distance of the two boxes before it', () => {
    const s = snapBox(box(277, 0), [box(0, 0), box(140, 0)], 6);
    expect(s.dx).toBe(3);
  });
});

describe('edges', () => {
  it('moves only the edge that is pulled', () => {
    const s = snapEdges(box(300, 0, 97), { x: 397, y: null }, [box(400, 300)], 6);
    expect(s).toMatchObject({ dx: 3, dy: 0 });
    expect(s.guides).toHaveLength(1);
  });
});

describe('candidates', () => {
  it('are on screen, do not move and have edges', () => {
    const e = createEditor(undefined, { viewport: { w: 500, h: 500 } });
    const add = (el: El) => e.getState().put([el]);
    const near = makeEl(e, 'shape', box(10, 10));
    const mover = makeEl(e, 'shape', box(200, 10));
    [near, mover, makeEl(e, 'shape', box(900, 10)), makeEl(e, 'line', box(0, 0), { pts: [0, 0, 100, 60] })].forEach(add);
    expect(snapTargets(e.getState(), new Set([mover.id]))).toEqual([box(10, 10)]);
  });
});
