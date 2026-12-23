import { describe, expect, it } from 'vitest';
import { resolveLine } from '@/engine/connect';
import { elBox } from '@/engine/geometry';
import { bi } from '@/engine/theme';
import type { El, Lang, Scene } from '@/engine/types';
import {
  align, contentBox, distribute, duplicate, expandGroups, fitAll, frames, goTo, group, insertScene, makeEl, nudge, quickConnect, selectAll,
  setStatus, setStyle, tidy, toggleLock, ungroup, wrapInFrame, connect,
} from '@/editor/actions';
import { createEditor, DEFAULT_SETTINGS, els, getEl, toScene, type Editor } from '@/editor/store';

const VIEW = { w: 1000, h: 800 };
const board = (viewLang: Lang = 'ar') => createEditor(undefined, { viewport: VIEW, viewLang });
const at = (e: Editor, id: string) => getEl(e.getState(), id)!;
const count = (e: Editor) => els(e.getState()).length;

/** A box in the space the board is seen in. */
function box(e: Editor, x: number, y = 0, o: Partial<El> = {}, w = 100, h = 60): string {
  const el = { ...makeEl(e, 'shape', { x, y, w, h }), ...o } as El;
  e.getState().put([el]);
  return el.id;
}
const pick = (e: Editor, ...ids: string[]) => e.getState().select(ids);

/** Runs a change and checks that a single undo takes all of it back. */
function oneStep(e: Editor, change: () => void) {
  const before = els(e.getState()).map((el) => [el.id, el.x, el.y, el.w, el.h, el.frame, el.groups.join(), el.locked]);
  change();
  e.getState().end();
  e.getState().undo();
  expect(els(e.getState()).map((el) => [el.id, el.x, el.y, el.w, el.h, el.frame, el.groups.join(), el.locked])).toEqual(before);
  e.getState().redo();
}

describe('align', () => {
  it('starts at the right in Arabic and at the left in English', () => {
    for (const lang of ['ar', 'en'] as const) {
      const e = board(lang);
      const [a, b] = [box(e, 0), box(e, 300, 100, {}, 50)];
      pick(e, a, b);
      oneStep(e, () => align(e, 'start'));
      const [first, second] = lang === 'ar' ? [250, 300] : [0, 0];
      expect(at(e, a).x).toBeCloseTo(first);
      expect(at(e, b).x).toBeCloseTo(second);
    }
  });

  it('moves groups as one, lets frames bring their content and leaves locked elements', () => {
    const e = board('en');
    const [a, b, c] = [box(e, 0, 0), box(e, 50, 100), box(e, 400, 200)];
    const locked = box(e, 900, 0, { locked: true });
    pick(e, a, b);
    group(e);
    pick(e, a, b, c, locked);
    align(e, 'end');
    expect([at(e, a).x, at(e, b).x, at(e, c).x, at(e, locked).x]).toEqual([350, 400, 400, 900]);
  });

  it('does nothing with a single thing', () => {
    const e = board();
    pick(e, box(e, 10));
    const { base } = e.getState();
    align(e, 'top');
    expect(e.getState().base).toBe(base);
  });
});

describe('distribute and tidy', () => {
  it('makes equal gaps between different widths', () => {
    const e = board();
    const [a, b, c] = [box(e, 0, 0, {}, 100), box(e, 120, 0, {}, 40), box(e, 400, 0, {}, 100)];
    pick(e, c, a, b);
    oneStep(e, () => distribute(e, 'x'));
    expect([at(e, a).x, at(e, b).x, at(e, c).x]).toEqual([0, 230, 400]);
  });

  it('puts a loose pile in rows that read from the right in Arabic', () => {
    const e = board('ar');
    const first = box(e, 520, 8);
    const second = box(e, 300, -6);
    const third = box(e, 505, 170);
    pick(e, first, second, third);
    oneStep(e, () => tidy(e));
    const [a, b, c] = [first, second, third].map((id) => at(e, id));
    expect(a.y).toBe(b.y);
    expect(a.x).toBeGreaterThan(b.x);
    expect(c.x).toBe(a.x);
    expect(c.y).toBeGreaterThan(a.y + a.h);
  });
});

describe('nudge', () => {
  it('moves in the direction that is seen, also in the mirrored view', () => {
    const e = board('en');
    const a = box(e, 100);
    pick(e, a);
    oneStep(e, () => nudge(e, 10, 0));
    expect(at(e, a).x).toBe(110);
    // The board is stored for Arabic, so the stored place went the other way.
    expect(e.getState().base[a].x).toBe(-210);
  });

  it('leaves a line between two shapes to its shapes and keeps locked elements in place', () => {
    const e = board();
    const [a, b] = [box(e, 0), box(e, 400)];
    connect(e, a, b);
    const line = e.getState().selection[0];
    const { version } = e.getState().base[line];
    const locked = box(e, 0, 300, { locked: true });
    selectAll(e);
    e.getState().select([...e.getState().selection, locked]);
    nudge(e, 0, 40);
    expect(e.getState().base[line].version).toBe(version);
    expect(at(e, locked).y).toBe(300);
    const el = at(e, line);
    if (el.type !== 'line') throw new Error('not a line');
    expect(resolveLine(el, (id) => getEl(e.getState(), id)).a.y).toBeCloseTo(70, 0);
  });
});

describe('groups', () => {
  it('groups, expands and ungroups', () => {
    const e = board();
    const [a, b, c] = [box(e, 0), box(e, 200), box(e, 400)];
    pick(e, a, b);
    oneStep(e, () => group(e));
    expect(expandGroups(e, [a]).sort()).toEqual([a, b].sort());
    expect(expandGroups(e, [c])).toEqual([c]);
    pick(e, a, b, c);
    group(e);
    expect(expandGroups(e, [c])).toHaveLength(3);
    expect(at(e, a).groups).toHaveLength(2);
    oneStep(e, () => ungroup(e));
    expect(at(e, c).groups).toHaveLength(0);
    expect(expandGroups(e, [a]).sort()).toEqual([a, b].sort());
  });
});

describe('copies', () => {
  it('duplicates shapes with the arrow between them, in reading direction', () => {
    const e = board('ar');
    const [a, b] = [box(e, 0), box(e, 400)];
    connect(e, a, b);
    selectAll(e);
    duplicate(e);
    expect(count(e)).toBe(6);
    const copy = els(e.getState()).filter((el) => e.getState().selection.includes(el.id));
    const line = copy.find((el) => el.type === 'line');
    const ids = copy.map((el) => el.id);
    if (line?.type !== 'line') throw new Error('no line');
    expect(ids).toContain(line.start?.id);
    expect(ids).toContain(line.end?.id);
    expect(line.start?.id).not.toBe(a);
    expect(Math.min(...copy.filter((el) => el.type === 'shape').map((el) => el.x))).toBe(-24);
  });

  it('gives copied groups ids of their own and copies a frame with its content', () => {
    const e = board();
    const [a, b] = [box(e, 0), box(e, 200)];
    pick(e, a, b);
    group(e);
    wrapInFrame(e);
    const [frame] = frames(e);
    pick(e, frame.id);
    duplicate(e, { x: 0, y: 900 });
    expect(frames(e)).toHaveLength(2);
    expect(count(e)).toBe(6);
    const copies = els(e.getState()).filter((el) => el.y > 500 && el.type === 'shape');
    expect(copies).toHaveLength(2);
    expect(copies[0].groups[0]).toBe(copies[1].groups[0]);
    expect(copies[0].groups[0]).not.toBe(at(e, a).groups[0]);
    expect(copies[0].frame).toBe(frames(e).find((f) => f.id !== frame.id)?.id);
  });

  it('inserts a board drawn in the other language mirrored and with new ids', () => {
    const source = createEditor(undefined, { viewport: VIEW, settings: { ...DEFAULT_SETTINGS, baseLang: 'en' }, viewLang: 'en' });
    const [a, b] = [box(source, 0), box(source, 300)];
    connect(source, a, b);
    const scene: Scene = toScene(source.getState());
    const e = board('ar');
    oneStep(e, () => insertScene(e, scene));
    const shapes = els(e.getState()).filter((el) => el.type === 'shape');
    expect(shapes.map((el) => el.id)).not.toContain(a);
    // The first step of an English board is on the left, of an Arabic one on the right.
    expect(shapes[0].x).toBeGreaterThan(shapes[1].x);
  });
});

describe('frames', () => {
  it('wraps the selection, goes to the back and takes it in as one step', () => {
    const e = board();
    const [a, b] = [box(e, 0), box(e, 300)];
    pick(e, a, b);
    oneStep(e, () => wrapInFrame(e));
    const [frame] = frames(e);
    expect(els(e.getState())[0].id).toBe(frame.id);
    expect(at(e, a).frame).toBe(frame.id);
    pick(e, frame.id);
    nudge(e, 0, 50);
    expect(at(e, b).y).toBe(50);
  });

  it('takes in what is nudged over its border', () => {
    const e = board();
    const frame = makeEl(e, 'frame', { x: 0, y: 0, w: 400, h: 400 });
    e.getState().put([frame]);
    const a = box(e, 380, 100);
    pick(e, a);
    nudge(e, -100, 0);
    expect(at(e, a).frame).toBe(frame.id);
    nudge(e, 300, 0);
    expect(at(e, a).frame).toBeNull();
  });
});

describe('quick connect', () => {
  it('adds a connected box on that side and opens its title', () => {
    const e = board();
    const a = box(e, 0, 0, { title: bi('طلب') });
    pick(e, a);
    oneStep(e, () => quickConnect(e, 'left'));
    const node = els(e.getState()).find((el) => el.type === 'shape' && el.id !== a)!;
    const line = els(e.getState()).find((el) => el.type === 'line')!;
    expect(node.x + node.w).toBeLessThan(0);
    expect(line).toMatchObject({ start: { id: a }, end: { id: node.id } });
    expect(node).toMatchObject({ title: { ar: '', en: '' } });
  });

  it('steps aside when the place is taken', () => {
    const e = board();
    const a = box(e, 0);
    for (let i = 0; i < 3; i++) {
      pick(e, a);
      quickConnect(e, 'right');
    }
    const boxes = els(e.getState()).filter((el) => el.type === 'shape').map((el) => elBox(el));
    expect(boxes).toHaveLength(4);
    for (const p of boxes) for (const q of boxes) if (p !== q) expect(p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h).toBe(false);
  });
});

describe('looks', () => {
  it('styles the selection, or the brush when nothing is selected', () => {
    const e = board();
    const a = box(e, 0);
    const locked = box(e, 200, 0, { locked: true });
    setStyle(e, { fill: '#ffc9c9' });
    expect(e.getState().brush.fill).toBe('#ffc9c9');
    pick(e, a, locked);
    const old = at(e, locked).stroke;
    setStyle(e, { stroke: '#e03131' });
    expect([at(e, a).stroke, at(e, locked).stroke]).toEqual(['#e03131', old]);
    setStatus(e, 'done');
    expect(at(e, a)).toMatchObject({ status: 'done' });
    expect(at(e, locked)).toMatchObject({ status: null });
  });

  it('grows a box whose letters got larger', () => {
    const e = board();
    const a = box(e, 0, 0, { title: bi('عنوان طويل من كلمات كثيرة') } as Partial<El>);
    pick(e, a);
    setStyle(e, { fontSize: 40 });
    expect(at(e, a).h).toBeGreaterThan(60);
    expect(at(e, a).y).toBe(0);
  });
});

describe('locks and views', () => {
  it('locks and unlocks, and never selects locked elements with the others', () => {
    const e = board();
    const [a, b] = [box(e, 0), box(e, 200)];
    pick(e, a);
    toggleLock(e);
    selectAll(e);
    expect(e.getState().selection).toEqual([b]);
    pick(e, a);
    toggleLock(e);
    expect(at(e, a).locked).toBe(false);
  });

  it('shows everything, or one element', () => {
    const e = board();
    expect(contentBox(e)).toBeNull();
    const a = box(e, 5000, 3000);
    box(e, 0);
    expect(contentBox(e)!.w).toBeGreaterThanOrEqual(5100);
    fitAll(e);
    expect(e.getState().camera.z).toBeLessThan(0.3);
    goTo(e, a);
    const { camera: c } = e.getState();
    const x = (at(e, a).x - c.x) * c.z;
    expect(x).toBeGreaterThan(0);
    expect(x).toBeLessThan(VIEW.w);
  });
});
