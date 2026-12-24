import { describe, expect, it } from 'vitest';
import { resolveLine } from '@/engine/connect';
import { bi, DEFAULT_STYLE } from '@/engine/theme';
import type { El, LineEl, Scene, ShapeEl, TableEl, TimelineEl } from '@/engine/types';
import { createEditor, DEFAULT_SETTINGS, els, getEl, isMirrored, toScene, wins, type Editor } from '@/editor/store';

const base = (id: string) => ({
  ...DEFAULT_STYLE, id, angle: 0, seed: 1, groups: [], frame: null, locked: false, link: null, z: 'a0', version: 0, nonce: 0, updated: 0, deleted: false,
});
const box = (id: string, x = 0, o: Partial<ShapeEl> = {}): ShapeEl => ({
  ...base(id), type: 'shape', kind: 'rect', x, y: 0, w: 100, h: 60, title: bi(id), body: bi(), font: 'hand', fontSize: 22, align: 'center', status: null, badge: null, ...o,
});
const arrow = (id: string, from: string | null, to: string | null): LineEl => ({
  ...base(id), type: 'line', x: 0, y: 0, w: 10, h: 0, pts: [0, 0, 10, 0], kind: 'flow', routing: 'curve', bend: 0, startHead: 'none', endHead: 'arrow',
  start: from ? { id: from, fx: 0.5, fy: 0.5 } : null, end: to ? { id: to, fx: 0.5, fy: 0.5 } : null, label: bi(), labelAt: 0.5, fontSize: 16,
});
const scene = (...elements: El[]): Scene => ({ format: 'freedraw', v: 1, title: 'لوحة', settings: DEFAULT_SETTINGS, elements, files: {} });
const xOf = (e: Editor, id: string) => getEl(e.getState(), id)?.x;
const order = (e: Editor) => els(e.getState()).map((el) => el.id).join('');
/** An edit that arrives from another device. */
const remote = (e: Editor, id: string, change: Partial<El>) => {
  const el = e.getState().base[id];
  e.getState().receive([{ ...el, ...change, version: el.version + 1 } as El]);
};

describe('changes', () => {
  it('puts, patches and removes with rising versions', () => {
    const e = createEditor();
    const { put, patch, remove } = e.getState();
    put([box('a'), box('b', 200)]);
    expect(e.getState().base.a.version).toBe(1);
    patch(['a'], { x: 50 });
    patch(['b', 'missing'], (el) => (el.x > 100 ? { x: el.x + 1 } : null));
    expect([xOf(e, 'a'), xOf(e, 'b')]).toEqual([50, 201]);
    expect(e.getState().base.a.version).toBe(2);
    e.getState().select(['a', 'b']);
    remove(['a']);
    expect(getEl(e.getState(), 'a')).toBeUndefined();
    expect(e.getState().base.a).toMatchObject({ deleted: true, version: 3 });
    expect(e.getState().selection).toEqual(['b']);
    expect(order(e)).toBe('b');
  });

  it('writes nothing when a patch declines', () => {
    const e = createEditor(scene(box('a')));
    const before = e.getState().base;
    e.getState().patch(['a'], () => null);
    expect(e.getState().base).toBe(before);
    expect(e.getState().canUndo).toBe(false);
  });

  it('leaves deleted elements out of the saved scene', () => {
    const e = createEditor(scene(box('a'), box('b')));
    e.getState().remove(['a']);
    expect(toScene(e.getState()).elements.map((el) => el.id)).toEqual(['b']);
  });
});

describe('undo', () => {
  it('goes back and forward one step at a time', () => {
    const e = createEditor();
    const s = e.getState();
    s.put([box('a')]);
    s.patch(['a'], { x: 10 });
    s.patch(['a'], { x: 20 });
    s.undo();
    expect(xOf(e, 'a')).toBe(10);
    s.undo();
    s.undo();
    expect(xOf(e, 'a')).toBeUndefined();
    expect(e.getState()).toMatchObject({ canUndo: false, canRedo: true });
    s.redo();
    s.redo();
    s.redo();
    expect(xOf(e, 'a')).toBe(20);
    expect(e.getState()).toMatchObject({ canUndo: true, canRedo: false });
    s.undo();
    s.patch(['a'], { x: 99 });
    expect(e.getState().canRedo).toBe(false);
  });

  it('treats a gesture as one step', () => {
    const e = createEditor(scene(box('a'), box('b', 200)));
    const s = e.getState();
    s.begin();
    for (let x = 1; x <= 30; x++) s.patch(['a'], { x });
    s.patch(['b'], { x: 300 });
    expect(e.getState().canUndo).toBe(false);
    s.end();
    s.undo();
    expect([xOf(e, 'a'), xOf(e, 'b')]).toEqual([0, 200]);
    expect(e.getState().canUndo).toBe(false);
    s.redo();
    expect([xOf(e, 'a'), xOf(e, 'b')]).toEqual([30, 300]);
  });

  it('rolls an aborted gesture back without a step', () => {
    const e = createEditor(scene(box('a')));
    const s = e.getState();
    s.begin();
    s.patch(['a'], { x: 70 });
    s.put([box('new')]);
    s.abort();
    expect(xOf(e, 'a')).toBe(0);
    expect(order(e)).toBe('a');
    expect(e.getState().canUndo).toBe(false);
    // The rollback is itself a newer version, or other devices would keep the dragged one.
    expect(e.getState().base.a.version).toBe(2);
  });

  it('forgets an element that was made and thrown away in one gesture', () => {
    const e = createEditor();
    const s = e.getState();
    s.begin();
    s.put([box('a')]);
    s.remove(['a']);
    s.end();
    expect(e.getState().canUndo).toBe(false);
  });

  it('closes an open gesture before undo and before redo', () => {
    const e = createEditor(scene(box('a')));
    const s = e.getState();
    s.patch(['a'], { x: 10 });
    s.undo();
    s.begin();
    s.patch(['a'], { x: 5 });
    s.redo();
    // The gesture was a new change, so there is nothing left to redo.
    expect(xOf(e, 'a')).toBe(5);
    s.undo();
    expect(xOf(e, 'a')).toBe(0);
  });

  it('undoes the same element twice in one call correctly', () => {
    const e = createEditor(scene(box('a')));
    e.getState().put([box('a', 5), box('a', 9)]);
    expect(xOf(e, 'a')).toBe(9);
    e.getState().undo();
    expect(xOf(e, 'a')).toBe(0);
  });

  it('starts empty after loading another board', () => {
    const e = createEditor(scene(box('a')));
    e.getState().patch(['a'], { x: 5 });
    e.getState().load(scene(box('b')));
    e.getState().undo();
    expect(order(e)).toBe('b');
    expect(e.getState().canUndo).toBe(false);
  });
});

describe('working together', () => {
  it('undoes my change and keeps what others changed since', () => {
    const e = createEditor(scene(box('a')));
    const s = e.getState();
    s.patch(['a'], { x: 40 });
    remote(e, 'a', { title: bi('جديد') } as Partial<El>);
    const seen = e.getState().base.a.version;
    s.undo();
    expect(getEl(e.getState(), 'a')).toMatchObject({ x: 0, title: bi('جديد') });
    expect(e.getState().base.a.version).toBe(seen + 1);
    s.redo();
    expect(getEl(e.getState(), 'a')).toMatchObject({ x: 40, title: bi('جديد') });
  });

  it('takes back a typed cell without breaking a table that got another column meanwhile', () => {
    const cells = (...rows: string[][]) => rows.map((row) => row.map((word) => bi(word)));
    const table: TableEl = { ...base('t'), type: 'table', x: 0, y: 0, w: 200, h: 80, cols: [100, 100], rows: [40, 40], cells: cells(['أ', 'ب'], ['ج', 'د']), header: true, font: 'hand', fontSize: 18 };
    const e = createEditor(scene(table));
    e.getState().patch(['t'], { cells: cells(['أ', 'ب'], ['جج', 'د']) } as Partial<El>);
    remote(e, 't', { w: 300, cols: [100, 100, 100], cells: cells(['أ', 'ب', '١'], ['جج', 'د', '٢']) } as Partial<El>);
    e.getState().undo();
    const now = () => e.getState().base.t as TableEl;
    expect(now()).toMatchObject({ w: 300, cols: [100, 100, 100], cells: cells(['أ', 'ب', '١'], ['ج', 'د', '٢']) });
    e.getState().redo();
    expect(now().cells).toEqual(cells(['أ', 'ب', '١'], ['جج', 'د', '٢']));
  });

  it('takes back a milestone text and keeps the milestone that somebody added', () => {
    const item = (id: string, word = id) => ({ id, title: bi(word), detail: bi(), status: 'idea' as const });
    const line = { ...base('t'), type: 'timeline', x: 0, y: 0, w: 400, h: 100, title: bi(), items: [item('one'), item('two')], fontSize: 18 } as unknown as TimelineEl;
    const e = createEditor(scene(line));
    e.getState().patch(['t'], { items: [item('one', 'أول'), item('two')] } as Partial<El>);
    remote(e, 't', { items: [item('one', 'أول'), item('two'), item('three')] } as Partial<El>);
    e.getState().undo();
    expect((e.getState().base.t as TimelineEl).items).toEqual([item('one'), item('two'), item('three')]);
  });

  it('does not bring back an element that somebody else deleted', () => {
    const e = createEditor(scene(box('a')));
    e.getState().patch(['a'], { x: 40 });
    remote(e, 'a', { deleted: true });
    e.getState().undo();
    expect(getEl(e.getState(), 'a')).toBeUndefined();
  });

  it('brings back what I deleted, with the latest content', () => {
    const e = createEditor(scene(box('a')));
    e.getState().remove(['a']);
    e.getState().undo();
    expect(xOf(e, 'a')).toBe(0);
    const mine = createEditor();
    mine.getState().put([box('n')]);
    remote(mine, 'n', { x: 77 });
    mine.getState().undo();
    expect(order(mine)).toBe('');
    mine.getState().redo();
    expect(xOf(mine, 'n')).toBe(77);
  });

  it('accepts newer elements only, and never as an undo step', () => {
    const e = createEditor(scene(box('a', 0, { version: 3, nonce: 10 })));
    const s = e.getState();
    s.receive([box('a', 1, { version: 2, nonce: 1 })]);
    expect(xOf(e, 'a')).toBe(0);
    s.select(['a']);
    s.receive([box('a', 2, { version: 4, nonce: 99, deleted: true }), box('c', 5, { version: 1 })], { title: 'اسم آخر' });
    expect(order(e)).toBe('c');
    expect(e.getState()).toMatchObject({ selection: [], canUndo: false, title: 'اسم آخر', metaRev: 0 });
  });

  it('breaks ties the same way on every device', () => {
    const [low, high] = [box('a', 0, { version: 2, nonce: 5 }), box('a', 9, { version: 2, nonce: 6 })];
    expect(wins(low, high)).toBe(true);
    expect(wins(high, low)).toBe(false);
    expect(wins(low, low)).toBe(false);
    expect(wins(low, undefined)).toBe(true);
    expect(wins(high, box('a', 0, { version: 1, nonce: 0 }))).toBe(true);
    const [one, two] = [createEditor(), createEditor()];
    one.getState().receive([low, high]);
    two.getState().receive([high, low]);
    expect(xOf(one, 'a')).toBe(xOf(two, 'a'));
  });
});

describe('the other language', () => {
  it('mirrors the view and stores base space', () => {
    const e = createEditor(scene(box('a', 30)), { viewport: { w: 800, h: 600 }, camera: { x: 0, y: 0, z: 1 } });
    e.getState().setViewLang('en');
    expect(isMirrored(e.getState())).toBe(true);
    expect(xOf(e, 'a')).toBe(-130);
    expect(e.getState().camera.x).toBe(-800);
    expect(e.getState().base.a).toMatchObject({ x: 30, version: 0 });
    e.getState().put([box('b', -500, { angle: 0.4 }), { ...arrow('l', 'b', null), bend: 20, pts: [0, 0, 80, 5] }]);
    expect(e.getState().base.b).toMatchObject({ x: 400, angle: -0.4 });
    expect(getEl(e.getState(), 'b')).toMatchObject({ x: -500, angle: 0.4 });
    expect(getEl(e.getState(), 'l')).toMatchObject({ bend: 20, pts: [0, 0, 80, 5] });
    e.getState().patch(['b'], (el) => ({ x: el.x + 10 }));
    expect(e.getState().base.b.x).toBe(390);
    e.getState().setViewLang('ar');
    expect(e.getState().camera.x).toBeCloseTo(0);
    expect(xOf(e, 'b')).toBe(390);
  });

  it('undoes across a language switch', () => {
    const e = createEditor(scene(box('a', 30)));
    e.getState().patch(['a'], { x: 50 });
    e.getState().setViewLang('en');
    e.getState().undo();
    expect(e.getState().base.a.x).toBe(30);
  });
});

describe('removing a shape', () => {
  const board = () => createEditor(scene(box('a'), box('b', 300), arrow('l', 'a', 'b'), box('f', 0, { frame: 'a' })));

  it('leaves its arrows where they were drawn', () => {
    const e = board();
    const find = (id: string) => getEl(e.getState(), id);
    const before = resolveLine(find('l') as LineEl, find);
    e.getState().remove(['b']);
    const l = find('l') as LineEl;
    const after = resolveLine(l, find);
    expect(l.end).toBeNull();
    expect(l.start).toEqual({ id: 'a', fx: 0.5, fy: 0.5 });
    expect(after.b).toEqual(before.b);
    expect(after.a).toEqual(before.a);
  });

  it('does the same on the mirrored board, and undo binds the arrow again', () => {
    const e = board();
    e.getState().setViewLang('en');
    const find = (id: string) => getEl(e.getState(), id);
    const before = resolveLine(find('l') as LineEl, find);
    e.getState().remove(['a']);
    const after = resolveLine(find('l') as LineEl, find);
    expect(after.a.x).toBeCloseTo(before.a.x);
    expect(after.b.x).toBeCloseTo(before.b.x);
    expect(find('f')?.frame).toBeNull();
    e.getState().undo();
    expect(find('l')).toMatchObject({ start: { id: 'a' }, end: { id: 'b' } });
    expect(find('f')?.frame).toBe('a');
  });

  it('removes an arrow together with its shapes', () => {
    const e = board();
    e.getState().remove(['a', 'b', 'l']);
    expect(order(e)).toBe('f');
  });
});

describe('order', () => {
  const stack = () => createEditor(scene(box('a', 0, { z: 'a0' }), box('b', 0, { z: 'a1' }), box('c', 0, { z: 'a2' }), box('d', 0, { z: 'a3' })));

  it('moves to the front, to the back and by one step', () => {
    const e = stack();
    const s = e.getState();
    s.reorder(['a'], 'front');
    expect(order(e)).toBe('bcda');
    s.reorder(['d', 'c'], 'back');
    expect(order(e)).toBe('cdba');
    s.reorder(['c'], 'forward');
    expect(order(e)).toBe('dcba');
    s.reorder(['a'], 'backward');
    expect(order(e)).toBe('dcab');
    s.undo();
    expect(order(e)).toBe('dcba');
  });

  it('makes no undo step when there is nowhere to go', () => {
    const e = stack();
    e.getState().reorder(['d'], 'forward');
    e.getState().reorder(['a', 'b'], 'back');
    expect(order(e)).toBe('abcd');
    expect(e.getState().canUndo).toBe(false);
  });

  it('works when two devices chose the same key', () => {
    const e = createEditor(scene(box('a', 0, { z: 'a0' }), box('b', 0, { z: 'a0' }), box('c', 0, { z: 'a0' }), box('d', 0, { z: 'a1' })));
    expect(order(e)).toBe('abcd');
    e.getState().reorder(['a'], 'forward');
    expect(order(e)).toBe('bacd');
    e.getState().reorder(['d'], 'backward');
    expect(order(e)).toBe('badc');
    expect(new Set(els(e.getState()).map((el) => el.z)).size).toBe(4);
  });

  it('hands out keys above everything, tombstones included', () => {
    const e = stack();
    e.getState().remove(['d']);
    const [one, two] = e.getState().topZ(2);
    expect(one > 'a3' && two > one).toBe(true);
    expect(createEditor().getState().topZ()).toHaveLength(1);
  });
});
