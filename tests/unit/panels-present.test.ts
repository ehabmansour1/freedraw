import { describe, expect, it } from 'vitest';
import { bi } from '@/engine/theme';
import type { El, Op } from '@/engine/types';
import { settle, type Choices } from '@/editor/ui/panels/export/options';
import { cameraOfSlide, restsOn, slidesOf, swipeTurn, turnOf, turnTo } from '@/editor/ui/panels/present/slides';
import { clockText } from '@/editor/ui/panels/present/timer';
import { dashUntil, planOf } from '@/editor/ui/panels/replay/strokes';
import { drawingTime, inDrawingOrder, progressAt, timelineOf } from '@/editor/ui/panels/replay/timeline';
import { frame, pen, shape } from '@/editor/ui/panels/shared/make';

const VIEW = { w: 1000, h: 600 };
const key = (k: string, shiftKey = false) => ({ key: k, shiftKey });

describe('slides', () => {
  const f = frame({ x: 0, y: 0, w: 800, h: 400 }, bi('البداية', 'Start'));

  it('are the frames, or the whole board', () => {
    expect(slidesOf([f], { x: 0, y: 0, w: 9, h: 9 }, 'en')).toMatchObject([{ id: f.id, title: 'Start' }]);
    expect(slidesOf([], { x: 0, y: 0, w: 9, h: 9 }, 'ar')).toHaveLength(1);
    expect(slidesOf([], null, 'ar')).toEqual([]);
  });

  it('turn in the reading direction of the board', () => {
    expect(turnOf(key('ArrowLeft'), 'ar')).toBe('next');
    expect(turnOf(key('ArrowLeft'), 'en')).toBe('back');
    expect(turnOf(key('ArrowRight'), 'en')).toBe('next');
    for (const lang of ['ar', 'en'] as const) {
      expect(turnOf(key('PageDown'), lang)).toBe('next');
      expect(turnOf(key('PageUp'), lang)).toBe('back');
      expect(turnOf(key(' '), lang)).toBe('next');
      expect(turnOf(key(' ', true), lang)).toBe('back');
    }
    expect(turnOf(key('x'), 'ar')).toBeNull();
    // A finger that moves to the right brings the next Arabic slide in from the left.
    expect(swipeTurn(80, 'ar')).toBe('next');
    expect(swipeTurn(80, 'en')).toBe('back');
  });

  it('stop at both ends', () => {
    expect(turnTo('next', 2, 3)).toBe(2);
    expect(turnTo('back', 0, 3)).toBe(0);
    expect([turnTo('first', 2, 3), turnTo('last', 0, 3)]).toEqual([0, 2]);
  });

  it('know when the camera has landed', () => {
    const target = cameraOfSlide(slidesOf([f], null, 'ar')[0], VIEW);
    expect(restsOn(target, target)).toBe(true);
    expect(restsOn({ ...target, x: target.x + 5 }, target)).toBe(false);
    expect(restsOn({ ...target, z: target.z * 1.1 }, target)).toBe(false);
  });

  it('show the time that is left', () => {
    expect([clockText(60_000), clockText(59_001), clockText(1), clockText(0), clockText(600_000)]).toEqual(['1:00', '1:00', '0:01', '0:00', '10:00']);
  });
});

describe('replay', () => {
  const el = (id: string, updated: number, z: string): El => ({ ...shape({ x: 0, y: 0, w: 100, h: 50 }), id, updated, z });

  it('draws in the order things were made', () => {
    const els = [el('late', 30, 'a1'), el('upper', 10, 'a3'), el('lower', 10, 'a2')];
    expect(inDrawingOrder(els).map((e) => e.id)).toEqual(['lower', 'upper', 'late']);
    expect(timelineOf([...els, { ...el('gone', 1, 'a0'), deleted: true }]).steps).toHaveLength(3);
  });

  it('gives longer strokes more time, within limits', () => {
    const stroke = (n: number) => drawingTime(pen({ x: 0, y: 0 }, Array.from({ length: n }, (_, i) => [i * 10, 0, 0.5]).flat()));
    expect(stroke(3)).toBeLessThan(stroke(60));
    expect(stroke(60)).toBeLessThanOrEqual(stroke(5000));
    expect(stroke(5000)).toBeLessThanOrEqual(1800);
  });

  it('finds the element that is being drawn, forwards and backwards', () => {
    const line = timelineOf([el('a', 1, 'a1'), el('b', 2, 'a2')]);
    const [a, b] = line.steps;
    expect(progressAt(line, 0)).toEqual({ done: 0, part: 0 });
    expect(progressAt(line, a.ms / 2)).toEqual({ done: 0, part: 0.5 });
    expect(progressAt(line, (a.ms + b.from) / 2)).toEqual({ done: 1, part: 0 });
    expect(progressAt(line, line.total)).toEqual({ done: 2, part: 0 });
    expect(progressAt(timelineOf([]), 0)).toEqual({ done: 0, part: 0 });
  });

  it('never takes longer than a minute', () => {
    const line = timelineOf(Array.from({ length: 2000 }, (_, i) => el(`e${i}`, i, 'a1')));
    expect(line.total).toBe(60_000);
    const last = line.steps[line.steps.length - 1];
    expect(last.from + last.ms).toBeCloseTo(60_000, 3);
  });

  it('draws the outline, then the filling, then the words', () => {
    const outline: Op = { t: 'path', d: 'M0 0L1 1', stroke: '#000' };
    const hatching: Op = { t: 'path', d: 'M0 0L1 1', stroke: '#000', clip: 'M0 0' };
    const words: Op = { t: 'text', x: 0, y: 0, s: 'نص', size: 20, font: 'x', fill: '#000', anchor: 'right', dir: 'rtl' };
    const plan = planOf([hatching, outline, words], () => 1);
    expect(plan.map((p) => p.op)).toEqual([hatching, outline, words]);
    const [h, o, w] = plan;
    expect(o.from).toBe(0);
    expect(h.from).toBeCloseTo(o.to);
    expect(w.from).toBeCloseTo(h.to);
    expect(w.to).toBeCloseTo(1);
    expect(planOf([words], () => 1)[0]).toMatchObject({ from: 0, to: 1 });
  });

  it('cuts dashes off where the pen is', () => {
    expect(dashUntil(undefined, 30)).toEqual([30, 1e6]);
    expect(dashUntil([10, 5], 22)).toEqual([10, 5, 7, 1e6]);
    expect(dashUntil([10, 5], 12)).toEqual([10, 2, 0, 1e6]);
  });
});

describe('export choices', () => {
  const picked: Choices = { format: 'pdf', scope: 'pages', frame: 'f', tongue: 'both', theme: 'light', paper: true, scale: '2' };

  it('fall back when a format cannot take them', () => {
    expect(settle(picked)).toEqual(picked);
    expect(settle({ ...picked, format: 'png' })).toMatchObject({ scope: 'board', tongue: 'both' });
    expect(settle({ ...picked, format: 'video' })).toMatchObject({ scope: 'board', tongue: 'ar' });
  });
});
