import { beforeEach, describe, expect, it } from 'vitest';
import { bi, STATUS } from '@/engine/theme';
import { boundsOf, boxContains, boxHit } from '@/engine/geometry';
import { makeDate, makeKanban, makeSwimlanes, makeTable, makeTimeline } from '@/editor/ui/panels/insert/build';
import { bothDates, dateIn } from '@/editor/ui/panels/insert/dates';
import { placeMap, toMap, toWorld } from '@/editor/ui/panels/minimap/map';
import { carry, layOut, moved, type Slide } from '@/editor/ui/panels/outline/reorder';
import { changedNames, shownNames } from '@/editor/ui/panels/settings/names';
import { cameraFor, flight, viewBox } from '@/editor/ui/panels/shared/camera';
import { frame, shape } from '@/editor/ui/panels/shared/make';
import { beside, freePlace } from '@/editor/ui/panels/shared/place';
import { inReadingOrder } from '@/editor/ui/panels/shared/reading';
import { makeStamp, MARKS, WORDS } from '@/editor/ui/panels/stamps/marks';

const VIEW = { w: 1000, h: 600 };
const slide = (id: string, x: number, y: number, w = 300, h = 200): Slide => ({ id, box: { x, y, w, h } });

describe('camera', () => {
  it('fits a box into the part that no panel covers', () => {
    const box = { x: 100, y: 50, w: 400, h: 400 };
    const camera = cameraFor(box, VIEW, { inset: { left: 300, top: 40 } });
    const left = (box.x - camera.x) * camera.z;
    expect(left).toBeGreaterThanOrEqual(300 - 1e-6);
    expect((box.y - camera.y) * camera.z).toBeGreaterThanOrEqual(40 - 1e-6);
    expect(boxContains(viewBox(camera, VIEW), box)).toBe(true);
    expect(cameraFor({ x: 0, y: 0, w: 1, h: 1 }, VIEW, { maxZoom: 2 }).z).toBe(2);
  });

  it('flies from one place exactly to the other', () => {
    const [from, to] = [{ x: 0, y: 0, z: 1 }, { x: 5000, y: -900, z: 0.6 }];
    const path = flight(from, to, VIEW);
    for (const key of ['x', 'y', 'z'] as const) {
      expect(path.at(0)[key]).toBeCloseTo(from[key], 3);
      expect(path.at(1)[key]).toBeCloseTo(to[key], 3);
    }
    // A long way is seen from higher up.
    expect(path.at(0.5).z).toBeLessThan(0.6);
    const still = flight(from, from, VIEW);
    expect(Number.isFinite(still.at(0.5).x)).toBe(true);
  });
});

describe('small map', () => {
  it('shows the drawing and the view, and finds the way back', () => {
    const [content, view] = [{ x: -500, y: 0, w: 2000, h: 900 }, { x: 4000, y: 100, w: 800, h: 500 }];
    const p = placeMap(content, view, { w: 190, h: 120 });
    for (const b of [toMap(p, content), toMap(p, view)]) expect(boxContains({ x: 0, y: 0, w: 190, h: 120 }, b)).toBe(true);
    const at = toWorld(p, toMap(p, { x: 123, y: 45, w: 0, h: 0 }));
    expect(at.x).toBeCloseTo(123);
    expect(at.y).toBeCloseTo(45);
  });
});

describe('order of slides', () => {
  // Arabic: a is on the right and read first.
  const [a, b, c] = [slide('a', 800, 0), slide('b', 400, 0), slide('c', 800, 400)];
  const after = (from: number, to: number) => {
    const corners = layOut([a, b, c], from, to, 'ar');
    const all = [a, b, c].map((s) => ({ ...s, box: { ...s.box, ...corners.get(s.id) } }));
    return inReadingOrder(all, (s) => s.box, 'ar').map((s) => s.id);
  };

  it('lays the frames out in the new order', () => {
    expect(moved(['a', 'b', 'c'], 0, 2)).toEqual(['b', 'c', 'a']);
    expect(after(0, 1)).toEqual(['b', 'a', 'c']);
    expect(after(2, 0)).toEqual(['c', 'a', 'b']);
    expect(after(0, 2)).toEqual(['b', 'c', 'a']);
    expect(layOut([a, b, c], 1, 1, 'ar').size).toBe(0);
  });

  it('takes along what lies in a frame', () => {
    const home = { ...frame({ x: 800, y: 0, w: 300, h: 200 }, bi('أ')), id: 'a' };
    const inside = { ...shape({ x: 850, y: 20, w: 50, h: 50 }), frame: 'a' };
    const outside = shape({ x: 0, y: 0, w: 50, h: 50 });
    const next = carry([home, inside, outside], new Map([['a', { x: 400, y: 100 }]]));
    expect(next).toHaveLength(2);
    expect(next.find((e) => e.id === inside.id)).toMatchObject({ x: 450, y: 120 });
  });
});

describe('room for new things', () => {
  const view = { x: 0, y: 0, w: 1000, h: 600 };
  const size = { w: 200, h: 100 };
  const boxAt = (p: { x: number; y: number }) => ({ x: p.x - 100, y: p.y - 50, w: 200, h: 100 });

  it('takes the middle when it is free, otherwise the nearest free place', () => {
    expect(freePlace([], view, size)).toEqual({ x: 500, y: 300 });
    const taken = { box: { x: 420, y: 250, w: 160, h: 100 }, frame: false };
    const p = freePlace([taken], view, size)!;
    expect(boxHit(taken.box, boxAt(p))).toBe(false);
    expect(boxContains(view, boxAt(p))).toBe(true);
    expect(freePlace([{ box: view, frame: false }], view, size)).toBeNull();
  });

  it('may use the inside of a frame but not its border', () => {
    expect(freePlace([{ box: view, frame: true }], view, size)).toEqual({ x: 500, y: 300 });
    const border = { x: 480, y: -10, w: 900, h: 900 };
    const box = boxAt(freePlace([{ box: border, frame: true }], view, size)!);
    expect(boxContains(border, box) || !boxHit(border, box)).toBe(true);
  });

  it('goes on where reading goes on', () => {
    const content = { x: 0, y: 0, w: 500, h: 500 };
    expect(beside(content, size, 'ar').x).toBeLessThan(0);
    expect(beside(content, size, 'en').x).toBeGreaterThan(500);
    expect(beside(content, size, 'en').y).toBe(50);
  });
});

describe('ready pieces', () => {
  it('writes the date in both calendars with Latin digits', () => {
    const day = new Date(2026, 11, 23, 12);
    expect(dateIn('gregorian', day)).toEqual({ ar: '23 ديسمبر 2026', en: '23 December 2026' });
    expect(dateIn('hijri', day)).toEqual({ ar: '14 رجب 1448 هـ', en: '14 Rajab 1448 AH' });
    expect(bothDates(day).ar).toBe('14 رجب 1448 هـ الموافق 23 ديسمبر 2026');
    expect(makeDate(bothDates(day))).toHaveLength(1);
  });

  it('builds tables of the chosen size', () => {
    const [t] = makeTable(3, 4);
    expect(t).toMatchObject({ type: 'table' });
    if (t.type !== 'table') return;
    expect([t.rows.length, t.cols.length, t.cells.length, t.cells[0].length]).toEqual([3, 4, 3, 4]);
    expect(t.w).toBe(t.cols.reduce((sum, w) => sum + w, 0));
  });

  it('keeps the cards of a task board in the frame and uses the names of the board', () => {
    const els = makeKanban('ar', { progress: { ar: 'تحت التنفيذ', en: 'Ongoing' } });
    const home = els.find((e) => e.type === 'frame')!;
    for (const el of els) {
      if (el === home) continue;
      expect(el.frame).toBe(home.id);
      expect(boxContains(home, el)).toBe(true);
    }
    expect(JSON.stringify(els)).toContain('تحت التنفيذ');
    expect(JSON.stringify(els)).not.toContain(STATUS.progress.name.ar);
    expect(makeSwimlanes().every((e) => e.type === 'frame')).toBe(true);
    expect(makeTimeline()[0]).toMatchObject({ type: 'timeline' });
  });

  it('places every stamp as one group around the pointer, in both languages', () => {
    for (const { id } of [...WORDS, ...MARKS]) {
      const els = makeStamp(id, '#1971c2', { x: 300, y: 200 });
      const box = boundsOf(els)!;
      expect(box.x + box.w / 2).toBeCloseTo(300, 0);
      expect(box.y + box.h / 2).toBeCloseTo(200, 0);
      if (els.length > 1) expect(new Set(els.map((e) => e.groups.join())).size).toBe(1);
      expect(els.every((e) => !e.frame)).toBe(true);
    }
    const words = JSON.stringify(makeStamp('approved', null, { x: 0, y: 0 }));
    expect(words).toContain('معتمد');
    expect(words).toContain('Approved');
  });
});

describe('names of the statuses', () => {
  let names = shownNames({});
  beforeEach(() => {
    names = shownNames({});
  });

  it('stores only what differs from the usual names', () => {
    expect(changedNames(names)).toEqual({});
    expect(changedNames({ ...names, done: { ar: ' مكتمل ', en: '' } })).toEqual({ done: { ar: 'مكتمل', en: STATUS.done.name.en } });
    expect(changedNames({ ...names, done: { ar: '  ', en: '' } })).toEqual({});
    expect(shownNames({ done: { ar: 'مكتمل', en: 'Done' } }).done.ar).toBe('مكتمل');
  });
});
