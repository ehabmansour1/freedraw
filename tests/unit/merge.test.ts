import { describe, expect, it } from 'vitest';
import type { El, LineEl, TableEl, TimelineEl } from '@/engine/types';
import { equal, mergeEl, mergeSettings, sameContent } from '@/sync/merge';
import { align, mergeOrder } from '@/sync/merge-list';
import { EVERY_TYPE, SETTINGS, shape } from './server-kit';

const words = (ar: string, en = '') => ({ ar, en });
const one = <T extends El>(type: T['type']) => EVERY_TYPE.find((el) => el.type === type) as T;
/** An edited copy, stamped the way the store does it. */
const edited = <T extends El>(el: T, change: Partial<T>, nonce = 1): T => ({ ...el, version: el.version + 1, nonce, ...change });

describe('elements', () => {
  const base = shape('a');

  it('keeps a move here and a text there, in either role', () => {
    const moved = edited(base, { x: 500, y: 90 });
    const typed = edited(base, { title: words('عنوان جديد', 'Box') }, 2);
    for (const merged of [mergeEl(base, moved, typed), mergeEl(base, typed, moved)]) {
      expect(merged).toMatchObject({ x: 500, y: 90, title: words('عنوان جديد', 'Box') });
    }
  });

  it('merges the two languages of one text', () => {
    const arabic = edited(base, { title: words('صندوق', 'Box') });
    const english = edited(base, { title: words('مربّع', 'Square') }, 2);
    expect(mergeEl(base, arabic, english)).toMatchObject({ title: words('صندوق', 'Square') });
  });

  it('prefers the local value when both changed the same field', () => {
    expect(mergeEl(base, edited(base, { x: 1 }), edited(base, { x: 2, y: 3 }, 2))).toMatchObject({ x: 1, y: 3 });
  });

  it('returns the remote copy itself when nothing of this side is left', () => {
    const remote = edited(base, { x: 7 }, 2);
    expect(mergeEl(base, edited(base, {}), remote)).toBe(remote);
    expect(mergeEl(base, edited(base, { x: 7 }), remote)).toBe(remote);
    expect(mergeEl(base, remote, edited(base, {}))).toBe(remote);
  });

  it('merges a badge field by field, but bindings only as a whole', () => {
    const badge = { status: 'done', text: words('تم'), pos: 'te' } as const;
    const from = shape('a', { badge });
    const merged = mergeEl(from, edited(from, { badge: { ...badge, pos: 'bs' } }), edited(from, { badge: { ...badge, text: words('انتهى') } }, 2));
    expect(merged).toMatchObject({ badge: { status: 'done', text: words('انتهى'), pos: 'bs' } });
    const line = one<LineEl>('line');
    const start = { id: 'other', fx: 0, fy: 0 };
    const nudged = { ...line.start!, fx: 0.9 };
    expect(mergeEl(line, edited(line, { start: nudged }), edited(line, { start }, 2))).toMatchObject({ start: nudged });
    expect(mergeEl(line, edited(line, { label: words('لا') }), edited(line, { start }, 2))).toMatchObject({ start, label: words('لا') });
  });

  it('adds a move to points that were redrawn on the other side', () => {
    const line = one<LineEl>('line');
    const moved = edited(line, { x: line.x + 100, y: line.y - 20 });
    const redrawn = edited(line, { x: line.x + 7, y: line.y + 7, pts: [0, 0, 93, 43] }, 2);
    for (const merged of [mergeEl(line, moved, redrawn), mergeEl(line, redrawn, moved)]) {
      expect(merged).toMatchObject({ x: line.x + 107, y: line.y - 13, pts: [0, 0, 93, 43] });
    }
  });

  it('lets editing beat deleting, from both sides', () => {
    const gone = edited(base, { deleted: true });
    const typed = edited(base, { title: words('باقٍ') }, 2);
    expect(mergeEl(base, gone, typed)).toMatchObject({ deleted: false, title: words('باقٍ') });
    expect(mergeEl(base, typed, gone)).toMatchObject({ deleted: false, title: words('باقٍ') });
    expect(mergeEl(base, gone, edited(base, {}, 2)).deleted).toBe(true);
    expect(mergeEl(base, edited(base, {}, 2), gone)).toBe(gone);
  });

  it('brings back what one side restored', () => {
    const tomb = shape('a', { deleted: true });
    const back = edited(tomb, { deleted: false });
    expect(mergeEl(tomb, back, edited(tomb, { x: 3 }, 2))).toMatchObject({ deleted: false, x: 3 });
    expect(mergeEl(tomb, edited(tomb, {}), back)).toBe(back);
  });

  it('fills empty fields when there is no common copy', () => {
    const merged = mergeEl(null, shape('a', { title: words('عربي', '') }), shape('a', { title: words('', 'English'), nonce: 5 }));
    expect(merged).toMatchObject({ title: words('عربي', 'English') });
  });
});

describe('timelines', () => {
  const base = one<TimelineEl>('timeline');
  const [first] = base.items;
  const item = (id: string, title = id) => ({ ...first, id, title: words(title) });

  it('keeps milestones that both sides added and edits of the same one', () => {
    const here = edited(base, { items: [{ ...first, title: words('انطلاق') }, item('here')] });
    const there = edited(base, { items: [item('there'), { ...first, status: 'done' }] }, 2);
    const merged = mergeEl(base, here, there) as TimelineEl;
    expect(merged.items.map((m) => m.id)).toEqual(['there', first.id, 'here']);
    expect(merged.items[1]).toMatchObject({ title: words('انطلاق'), status: 'done' });
  });

  it('drops a milestone only when nobody else edited it', () => {
    const three = { ...base, items: [first, item('b'), item('c')] };
    const without = edited(three, { items: [first] });
    const renamed = edited(three, { items: [first, item('b'), item('c', 'مهم')] }, 2);
    expect((mergeEl(three, without, renamed) as TimelineEl).items.map((m) => m.id)).toEqual([first.id, 'c']);
    expect((mergeEl(three, renamed, without) as TimelineEl).items.map((m) => m.id)).toEqual([first.id, 'c']);
  });
});

describe('tables', () => {
  const grid = (...rows: string[][]): TableEl => ({
    ...one<TableEl>('table'),
    cells: rows.map((row) => row.map((ar) => words(ar))),
    cols: rows[0].map(() => 100), rows: rows.map(() => 40), w: rows[0].length * 100, h: rows.length * 40,
  });
  const text = (el: El) => (el as TableEl).cells.map((row) => row.map((c) => c.ar));
  const fits = (el: El) => {
    const t = el as TableEl;
    expect([t.w, t.h]).toEqual([t.cols.reduce((a, b) => a + b, 0), t.rows.reduce((a, b) => a + b, 0)]);
    expect(t.cells.every((row) => row.length === t.cols.length) && t.cells.length === t.rows.length).toBe(true);
  };
  const base = grid(['أ', 'ب'], ['ج', 'د'], ['ه', 'و']);
  const cell = (from: TableEl, r: number, c: number, ar: string, nonce = 1) =>
    edited(from, { cells: from.cells.map((row, i) => row.map((v, j) => (i === r && j === c ? words(ar) : v))) }, nonce);

  it('merges cell by cell', () => {
    const merged = mergeEl(base, cell(base, 0, 0, 'أأ'), cell(base, 2, 1, 'وو', 2));
    expect(text(merged)).toEqual([['أأ', 'ب'], ['ج', 'د'], ['ه', 'وو']]);
    fits(merged);
  });

  it('puts an edit into the right cell after rows and columns moved', () => {
    const typed = cell(base, 2, 0, 'هه');
    const grown = edited(grid(['س', '', 'ع'], ['أ', '', 'ب'], ['ج', '', 'د'], ['ه', '', 'و']), {}, 2);
    for (const merged of [mergeEl(base, typed, grown), mergeEl(base, grown, typed)]) {
      expect(text(merged)).toEqual([['س', '', 'ع'], ['أ', '', 'ب'], ['ج', '', 'د'], ['هه', '', 'و']]);
      fits(merged);
    }
  });

  it('keeps a new row of one side and a new column of the other', () => {
    const row = edited(grid(['أ', 'ب'], ['ج', 'د'], ['ه', 'و'], ['ز', 'ح']), {});
    const column = edited(grid(['أ', 'ب', '١'], ['ج', 'د', '٢'], ['ه', 'و', '٣']), {}, 2);
    const merged = mergeEl(base, row, column);
    expect(text(merged)).toEqual([['أ', 'ب', '١'], ['ج', 'د', '٢'], ['ه', 'و', '٣'], ['ز', 'ح', '']]);
    fits(merged);
  });

  it('keeps a deleted row that somebody else was writing in', () => {
    const shorter = edited(grid(['أ', 'ب'], ['ه', 'و']), {});
    expect(text(mergeEl(base, shorter, cell(base, 1, 1, 'دد', 2)))).toEqual([['أ', 'ب'], ['ج', 'دد'], ['ه', 'و']]);
    expect(text(mergeEl(base, shorter, cell(base, 0, 0, 'أأ', 2)))).toEqual([['أأ', 'ب'], ['ه', 'و']]);
  });

  it('follows the rows when one was deleted and another one added', () => {
    const shifted = edited(grid(['ج', 'د'], ['ه', 'و'], ['', '']), {});
    const typed = cell(base, 2, 1, 'وو', 2);
    for (const merged of [mergeEl(base, shifted, typed), mergeEl(base, typed, shifted)]) {
      expect(text(merged)).toEqual([['ج', 'د'], ['ه', 'وو'], ['', '']]);
      fits(merged);
    }
  });

  it('does not take a typed answer that others have, too, for a row that moved', () => {
    const answers = grid(['نعم'], ['لا'], ['نعم']);
    for (const [here, there] of [[cell(answers, 1, 0, 'نعم'), cell(answers, 2, 0, 'ربما', 2)], [cell(answers, 2, 0, 'ربما'), cell(answers, 1, 0, 'نعم', 2)]]) {
      expect(text(mergeEl(answers, here, there))).toEqual([['نعم'], ['نعم'], ['ربما']]);
    }
  });

  it('never ends up without rows', () => {
    const two = grid(['أ', 'ب'], ['ج', 'د']);
    const merged = mergeEl(two, edited(grid(['أ', 'ب']), {}), edited(grid(['ج', 'د']), {}, 2));
    expect(text(merged)).toEqual([['أ', 'ب']]);
    fits(merged);
  });

  it('merges column widths and keeps the box in step', () => {
    const merged = mergeEl(base, edited(base, { cols: [150, 100], w: 250 }), edited(base, { cols: [100, 80], w: 180 }, 2)) as TableEl;
    expect([merged.cols, merged.w]).toEqual([[150, 80], 230]);
  });
});

describe('helpers', () => {
  it('compares values whatever the order of their keys', () => {
    expect(equal({ a: 1, b: [1, { c: null }] }, { b: [1, { c: null }], a: 1 })).toBe(true);
    expect(equal({ a: 1 }, { a: 1, b: undefined })).toBe(true);
    expect(equal([1, 2], [2, 1])).toBe(false);
    expect(equal({ 0: 1 }, [1])).toBe(false);
  });

  it('merges settings down to one language of one status name', () => {
    const base = { ...SETTINGS, statusNames: { done: words('تم', 'Done') } };
    const here = { ...base, paper: 'grid' as const, statusNames: { done: words('انتهى', 'Done') } };
    const there = { ...base, statusNames: { done: words('تم', 'Closed'), ready: words('جاهز', 'Set') } };
    expect(mergeSettings(base, here, there)).toEqual({
      ...SETTINGS, paper: 'grid', statusNames: { done: words('انتهى', 'Closed'), ready: words('جاهز', 'Set') },
    });
    const removed = { ...base, statusNames: {} };
    expect(mergeSettings(base, removed, { ...base, paper: 'lines' })).toEqual({ ...removed, paper: 'lines' });
  });

  it('matches rows after insertions and deletions', () => {
    expect(align(['a', 'b', 'c'], ['x', 'a', 'b', 'c'])).toEqual([-1, 0, 1, 2]);
    expect(align(['a', 'b', 'c'], ['a', 'c'])).toEqual([0, 2]);
    // One was edited, one is new.
    expect(align(['a', 'b'], ['a', 'B', 'n'])).toEqual([0, 1, -1]);
    expect(align([], ['a'])).toEqual([-1]);
  });

  it('follows the side that moved entries around', () => {
    const never = () => false;
    expect(mergeOrder(['a', 'b', 'c'], ['a', 'b', 'c', 'n'], ['c', 'a', 'b'], never, never)).toEqual(['c', 'n', 'a', 'b']);
    expect(mergeOrder(['a', 'b'], ['b', 'a'], ['a'], never, never)).toEqual(['a']);
  });

  it('is stable: merging a result again changes nothing', () => {
    for (const el of EVERY_TYPE) {
      const here = edited(el, { x: el.x + 5 } as Partial<El>);
      const there = edited(el, { y: el.y + 5, locked: true } as Partial<El>, 2);
      const merged = mergeEl(el, here, there);
      expect(sameContent(mergeEl(there, merged, there), merged)).toBe(true);
      expect(mergeEl(there, there, merged)).toBe(merged);
    }
  });
});
