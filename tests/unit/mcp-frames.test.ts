import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { LineEl, ShapeEl } from '@/engine/types';
import { blank, draw, inside, stored, type Assistant } from './mcp-kit';
import { freshDatabase } from './server-kit';

/** What belongs to a frame goes along with it, and nothing else does. */

const jobs: Promise<unknown>[] = [];
vi.mock('@vercel/functions', () => ({ waitUntil: (job: Promise<unknown>) => void jobs.push(job) }));

let cleanUp: () => Promise<void>;
beforeAll(async () => {
  cleanUp = await freshDatabase();
});
afterAll(async () => {
  await Promise.all(jobs);
  await cleanUp();
});

const edit = (ai: Assistant, board: string, ...changes: Record<string, unknown>[]) => ai.call('edit_items', { board, changes });

/** Two slides beside each other, with two shapes each and an arrow in the first one. */
async function slides() {
  const { ai, board } = await blank('en');
  const { by } = await draw(ai, board, [
    { type: 'frame', ref: 'f', x: 0, y: 0, w: 900, h: 600 }, { type: 'frame', ref: 'g', x: 1500, y: 0, w: 900, h: 600 },
    ...[['a', 'f', 100], ['b', 'f', 500], ['c', 'g', 1600], ['d', 'g', 2000]].map(([ref, frame, x]) => ({ type: 'shape', ref, title: ref, in: frame, x, y: 200 })),
    { type: 'arrow', ref: 'l', from: 'a', to: 'b' },
  ]);
  const id = Object.fromEntries(Object.entries(by).map(([ref, { id }]) => [ref, id])) as Record<'a' | 'b' | 'c' | 'd' | 'f' | 'g' | 'l', string>;
  return { ai, board, id };
}

describe('an arrow', () => {
  it('belongs to the frame of the items it connects, also after it was led to others', async () => {
    const { ai, board, id } = await slides();
    expect((await stored(ai, board))[id.l].frame).toBe(id.f);
    await edit(ai, board, { id: id.l, from: id.c, to: id.d });
    expect((await stored(ai, board))[id.l].frame).toBe(id.g);
    await ai.call('delete_items', { board, items: [id.f], with_contents: true });
    expect(Object.keys(await stored(ai, board)).sort()).toEqual([id.g, id.c, id.d, id.l].sort());
  });

  it('leaves a frame together with its items', async () => {
    const { ai, board, id } = await slides();
    await edit(ai, board, { id: id.a, in: null }, { id: id.b, in: null });
    expect((await stored(ai, board))[id.l].frame).toBeNull();
  });

  it('leaves a frame when it gets points far away, and so does a stroke', async () => {
    const { ai, board, id } = await slides();
    const { by } = await draw(ai, board, [
      { type: 'arrow', ref: 'free', points: [[200, 450], [400, 450]] }, { type: 'pen', ref: 'pen', points: [[200, 500], [400, 520]] },
    ]);
    const before = await stored(ai, board);
    expect([before[by.free.id].frame, before[by.pen.id].frame]).toEqual([id.f, id.f]);
    await edit(ai, board, { id: by.free.id, points: [[3000, 0], [3200, 0]] }, { id: by.pen.id, points: [[3000, 100], [3200, 120]] });
    const after = await stored(ai, board);
    expect([after[by.free.id].frame, after[by.pen.id].frame]).toEqual([null, null]);
  });

  it('keeps its way when only its look changes', async () => {
    const { ai, board } = await blank('en');
    const { items: [line] } = await draw(ai, board, [{ type: 'arrow', points: [[0, 0], [100, 300], [200, 0], [300, 300]] }]);
    await edit(ai, board, { id: line.id, routing: 'straight' });
    expect((await stored(ai, board))[line.id]).toMatchObject({ routing: 'straight', pts: [0, 0, 100, 300, 200, 0, 300, 300] });
  });

  it('keeps off another one that it is led beside', async () => {
    const { ai, board, id } = await slides();
    const { items: [other] } = await draw(ai, board, [{ type: 'arrow', from: id.a, to: id.c, label: 'two' }]);
    await edit(ai, board, { id: other.id, to: id.b });
    const now = await stored(ai, board);
    expect((now[id.l] as LineEl).bend).toBe(0);
    expect(Math.abs((now[other.id] as LineEl).bend)).toBeGreaterThan(40);
    // A third one, which runs the other way, takes the other side.
    const { items: [third] } = await draw(ai, board, [{ type: 'arrow', from: id.b, to: id.a }]);
    const bends = Object.values(await stored(ai, board)).filter((el): el is LineEl => el.type === 'line').map((el) => el.bend * (el.start!.id === id.a ? 1 : -1));
    expect(third).toBeDefined();
    expect(new Set(bends).size).toBe(3);
  });

  it('cannot be moved while something holds it', async () => {
    const { ai, board, id } = await slides();
    const { items: [line] } = await draw(ai, board, [{ type: 'arrow', from: id.a, points: [[600, 48]] }]);
    expect(await ai.refused('edit_items', { board, changes: [{ id: line.id, x: 400 }] })).toContain('hangs on an item');
    // Let go, it can.
    const { items: [moved] } = await edit(ai, board, { id: line.id, from: null, x: 4000 });
    expect(moved.box[0]).toBe(4000);
  });
});

describe('several changes in one call', () => {
  it.each([[0, 1], [1, 0]])('lead to the same places in any order', async (...order) => {
    const { ai, board, id } = await slides();
    const changes = [{ id: id.a, x: 350, y: 250 }, { id: id.f, x: 100 }];
    await edit(ai, board, ...order.map((i) => changes[i]));
    const now = await stored(ai, board);
    expect([now[id.f].x, now[id.a].x, now[id.a].y, now[id.b].x]).toEqual([100, 350, 250, 600]);
    expect([now[id.a].frame, now[id.b].frame, now[id.l].frame]).toEqual([id.f, id.f, id.f]);
  });

  it('keep an item in a frame that follows it', async () => {
    const { ai, board, id } = await slides();
    await edit(ai, board, { id: id.a, x: 5100 }, { id: id.f, x: 5000 });
    expect((await stored(ai, board))[id.a].frame).toBe(id.f);
    await edit(ai, board, { id: id.f, x: 9000 });
    expect((await stored(ai, board))[id.a].x).toBe(9100);
  });

  it('put the bends of an arrow where they were asked for', async () => {
    const { ai, board, id } = await slides();
    await edit(ai, board, { id: id.l, points: [[490, -200]] }, { id: id.a, y: 700 }, { id: id.b, y: 700 });
    const line = (await stored(ai, board))[id.l] as LineEl;
    expect([line.x + line.pts[2], line.y + line.pts[3]]).toEqual([490, -200]);
  });

  it('lock an item only after it was moved', async () => {
    const { ai, board, id } = await slides();
    await edit(ai, board, { id: id.f, x: 100, y: 300, title: 'new', locked: true });
    const now = await stored(ai, board);
    expect(now[id.f]).toMatchObject({ x: 100, y: 300, locked: true });
    expect(now[id.a]).toMatchObject({ x: 200, y: 500, locked: false });
  });
});

describe('locked items', () => {
  const pages = async () => {
    const { ai, board } = await blank('ar');
    const { by } = await draw(ai, board, [0, 1, 2].flatMap((i) => [
      { type: 'frame', ref: `f${i}`, x: 0, y: i * 700, w: 500, h: 600, locked: true },
      { type: 'note', ref: `n${i}`, title: `${i}`, x: 100, y: i * 700 + 100, in: `f${i}`, locked: true },
    ]));
    return { ai, board, frames: [0, 1, 2].map((i) => by[`f${i}`].id), notes: [0, 1, 2].map((i) => by[`n${i}`].id) };
  };

  it('go along with the page they are fixed on', async () => {
    const { ai, board, frames, notes } = await pages();
    await ai.call('arrange_items', { board, action: 'unlock', items: frames });
    await ai.call('arrange_items', { board, action: 'in_order', items: [frames[2], frames[0], frames[1]] });
    const now = await stored(ai, board);
    expect(now[frames[2]].y).toBe(0);
    for (const i of [0, 1, 2]) {
      expect(now[notes[i]].y - now[frames[i]].y).toBe(100);
      expect(now[notes[i]]).toMatchObject({ frame: frames[i], locked: true });
    }
  });

  it('are copied with the frame, whichever of them is locked', async () => {
    const { ai, board, frames, notes } = await pages();
    expect((await ai.call('arrange_items', { board, action: 'duplicate', items: [frames[0]] })).items).toHaveLength(2);
    await ai.call('arrange_items', { board, action: 'unlock', items: [notes[1]] });
    expect((await ai.call('arrange_items', { board, action: 'duplicate', items: [frames[1]] })).items).toHaveLength(2);
    await ai.call('arrange_items', { board, action: 'unlock', items: [frames[2]] });
    expect((await ai.call('arrange_items', { board, action: 'duplicate', items: [frames[2]] })).items).toHaveLength(2);
  });
});

describe('frames in frames', () => {
  it('move with all that is in them, however it is stacked', async () => {
    const { ai, board } = await blank('en');
    const { by } = await draw(ai, board, [
      { type: 'note', ref: 'n', title: 'N' }, { type: 'frame', ref: 'a', contains: ['n'] }, { type: 'frame', ref: 'b', contains: ['a'] }, { type: 'frame', ref: 'c', contains: ['b'] },
    ]);
    await ai.call('arrange_items', { board, action: 'to_back', items: [by.n.id] });
    await ai.call('arrange_items', { board, action: 'move', items: [by.c.id], by: { dx: 2000, dy: 0 } });
    const now = await stored(ai, board);
    for (const ref of ['n', 'a', 'b', 'c']) expect(now[by[ref].id].x, ref).toBe(by[ref].box[0] + 2000);
    expect((await ai.call('arrange_items', { board, action: 'duplicate', items: [by.c.id] })).items).toHaveLength(4);
  });

  it('keep an item that moves a little, and lose one that is moved out', async () => {
    const { ai, board } = await blank('en');
    const { by } = await draw(ai, board, [
      { type: 'note', ref: 'n', title: 'N', x: 100, y: 100 }, { type: 'frame', ref: 'a', contains: ['n'] }, { type: 'frame', ref: 'b', contains: ['a'], w: 900, h: 700 },
    ]);
    await edit(ai, board, { id: by.n.id, x: 105 });
    expect((await stored(ai, board))[by.n.id].frame).toBe(by.a.id);
    // The inner frame goes away, and takes its note along.
    await edit(ai, board, { id: by.a.id, x: 3000 });
    const now = await stored(ai, board);
    expect([now[by.a.id].frame, now[by.n.id].frame]).toEqual([null, by.a.id]);
    expect(await ai.call('delete_items', { board, items: [by.b.id], with_contents: true })).toMatchObject({ deleted: 1, left: 2 });
  });

  it('come from putting a frame around things on a slide', async () => {
    const { ai, board, id } = await slides();
    const { items: [frame] } = await ai.call('arrange_items', { board, action: 'frame', items: [id.a, id.b], title: 'Both' });
    const now = await stored(ai, board);
    expect([now[frame.id].frame, now[id.a].frame, now[id.l].frame]).toEqual([id.f, frame.id, frame.id]);
    // Paper on paper: above the slide, and below what is on it.
    expect(now[id.f].z < now[frame.id].z && now[frame.id].z < now[id.a].z).toBe(true);
    await edit(ai, board, { id: id.f, x: 3000 });
    expect((await stored(ai, board))[id.a].x).toBe(3100);
  });
});

describe('turned items', () => {
  it('stay where they are seen when their size changes', async () => {
    const { ai, board } = await blank('en');
    const { items: [shape] } = await draw(ai, board, [{ type: 'shape', title: 'T', x: 0, y: 0, w: 200, h: 100, angle: 90 }]);
    expect(shape.box).toEqual([50, -50, 100, 200]);
    const { items: [after] } = await edit(ai, board, { id: shape.id, h: 300 });
    expect(after.box).toEqual([50, -50, 300, 200]);
  });

  it('are drawn straight again when a stroke gets new points', async () => {
    const { ai, board } = await blank('en');
    const { items: [pen] } = await draw(ai, board, [{ type: 'pen', points: [[0, 0], [100, 0], [100, 50]], angle: 90 }]);
    const { items: [after] } = await edit(ai, board, { id: pen.id, points: [[0, 0], [400, 0], [400, 20]] });
    expect(after.box).toEqual([0, 0, 400, 20]);
  });
});

it('says when a colour cannot be seen because of the status', async () => {
  const { ai, board } = await blank('en');
  const { by, notes } = await draw(ai, board, [
    { type: 'shape', ref: 's', title: 'S', status: 'done' }, { type: 'note', ref: 'n', title: 'N', status: 'done', color: 'red' }, { type: 'shape', title: 'P', fill: 'red' },
  ]);
  expect(notes).toHaveLength(1);
  expect(notes![0]).toContain('The color of "n" cannot be seen');
  const red = await edit(ai, board, { id: by.s.id, fill: 'red' });
  expect(red.notes[0]).toContain('"status": null');
  expect(await edit(ai, board, { id: by.s.id, fill: 'red', status: null })).not.toHaveProperty('notes');
  expect((await stored(ai, board))[by.s.id] as ShapeEl).toMatchObject({ status: null });
});

describe('a new frame around things on a slide', () => {
  const slide = async () => {
    const { ai, board } = await blank('en');
    const { by } = await draw(ai, board, [
      { type: 'frame', ref: 'e', x: 0, y: 0, w: 1200, h: 700 },
      ...[['a', 100], ['b', 400], ['c', 900]].map(([ref, x]) => ({ type: 'shape', ref, title: ref, in: 'e', x, y: 20, w: 180, h: 96 })),
      { type: 'arrow', ref: 'ab', from: 'a', to: 'b' }, { type: 'arrow', ref: 'bc', from: 'b', to: 'c' },
    ]);
    return { ai, board, by };
  };

  it('stays on it, also where its border reaches over the edge, and the arrows stay as well', async () => {
    const { ai, board, by } = await slide();
    const { items: [frame] } = await draw(ai, board, [{ type: 'frame', contains: [by.a.id, by.b.id] }]);
    let now = await stored(ai, board);
    expect([now[frame.id].frame, now[by.a.id].frame, now[by.ab.id].frame, now[by.bc.id].frame]).toEqual([by.e.id, frame.id, frame.id, by.e.id]);
    await edit(ai, board, { id: by.e.id, x: 5000 });
    now = await stored(ai, board);
    expect([now[by.a.id].x, now[by.c.id].x]).toEqual([5100, 5900]);
    // Without it, everything lies on the slide again.
    await ai.call('delete_items', { board, items: [frame.id] });
    now = await stored(ai, board);
    expect([by.a, by.b, by.ab, by.bc].map(({ id }) => now[id].frame)).toEqual([by.e.id, by.e.id, by.e.id, by.e.id]);
  });

  it('brings its arrows when it is put on a slide later', async () => {
    const { ai, board, by } = await slide();
    const other = await draw(ai, board, [{ type: 'frame', ref: 'g', x: 3000, y: 0, w: 300, h: 300 }, { type: 'shape', ref: 'x', title: 'X', in: 'g', x: 3050, y: 100 }, { type: 'arrow', ref: 'l', from: 'x', to: by.c.id }]);
    expect((await stored(ai, board))[other.by.l.id].frame).toBeNull();
    await edit(ai, board, { id: other.by.g.id, x: 300, y: 300, in: by.e.id });
    expect((await stored(ai, board))[other.by.l.id].frame).toBe(by.e.id);
  });

  it('takes free things into the innermost one', async () => {
    const { ai, board } = await blank('en');
    const { by: { x, y } } = await draw(ai, board, [{ type: 'shape', ref: 'x', title: 'X', x: 100, y: 120 }, { type: 'shape', ref: 'y', title: 'Y', x: 700, y: 120 }]);
    const { by } = await draw(ai, board, [{ type: 'frame', ref: 'p', x: 0, y: 0, w: 1200, h: 800 }, { type: 'frame', ref: 's', in: 'p', x: 50, y: 60, w: 400, h: 400 }]);
    const now = await stored(ai, board);
    expect([now[x.id].frame, now[y.id].frame]).toEqual([by.s.id, by.p.id]);
  });
});

it('fills a frame first and then puts things near it, so that nothing lies on each other', async () => {
  const { ai, board } = await blank('en');
  const { by } = await draw(ai, board, [
    { type: 'frame', ref: 'e', x: 0, y: 0, w: 520, h: 184 }, { type: 'shape', ref: 'p', title: 'P', in: 'e', x: 32, y: 56, w: 180, h: 96 }, { type: 'shape', ref: 'q', title: 'Q', in: 'e', x: 308, y: 56, w: 180, h: 96 },
  ]);
  for (const near of [{ item: by.p.id, side: 'below' }, { item: by.e.id, side: 'below' }]) {
    const { overlaps, items: [beside, within] } = await draw(ai, board, [{ type: 'note', title: 'near', near }, { type: 'note', title: 'in', in: by.e.id }]);
    expect(overlaps).toBeUndefined();
    const now = await stored(ai, board);
    expect(now[within.id].frame).toBe(by.e.id);
    if (near.item === by.e.id) expect(now[beside.id].frame).toBeNull();
  }
});

describe('new items in frames', () => {
  it('need no name for the frame that holds them', async () => {
    const { ai, board } = await blank('en');
    const { items } = await draw(ai, board, [{ type: 'shape', ref: 'a', title: 'A' }, { type: 'shape', ref: 'b', title: 'B' }, { type: 'frame', title: 'Group', contains: ['a', 'b'] }]);
    const now = await stored(ai, board);
    expect([now[items[0].id].frame, now[items[1].id].frame]).toEqual([items[2].id, items[2].id]);
  });

  it.each(['ar', 'en'] as const)('stay in a frame that is there when they are near each other, %s', async (language) => {
    const { ai, board } = await blank(language);
    const { by: { f } } = await draw(ai, board, [{ type: 'frame', ref: 'f' }]);
    const { by, notes } = await draw(ai, board, [{ type: 'shape', ref: 'a', title: 'A', in: f.id }, { type: 'shape', ref: 'b', title: 'B', in: f.id, near: { item: 'a' } }]);
    expect(notes).toBeUndefined();
    expect([inside(by.a.box, f.box), inside(by.b.box, f.box)]).toEqual([true, true]);
    expect(Math.sign(by.b.box[0] - by.a.box[0])).toBe(language === 'ar' ? -1 : 1);
  });

  it('stand near what has its place already, in a new frame too', async () => {
    const { ai, board } = await blank('en');
    const first = await draw(ai, board, [
      { type: 'frame', ref: 'f' }, { type: 'shape', ref: 'a', title: 'A', in: 'f', x: 100, y: 100 }, { type: 'shape', ref: 'b', title: 'B', in: 'f', near: { item: 'a' } },
    ]);
    expect(first.by.b.box.slice(0, 2)).toEqual([376, 100]);
    expect(inside(first.by.b.box, first.by.f.box)).toBe(true);
    const { by: { e } } = await draw(ai, board, [{ type: 'shape', ref: 'e', title: 'E', x: 5000, y: 0 }]);
    const { by } = await draw(ai, board, [{ type: 'frame', ref: 'f', contains: [e.id, 'n'] }, { type: 'note', ref: 'n', title: 'N', near: { item: e.id, side: 'above' } }]);
    expect(by.n.box[1] + by.n.box[3]).toBeLessThan(0);
    expect(inside(by.n.box, by.f.box)).toBe(true);
    // What lies in another frame cannot be reached from in here, and that is said.
    const { notes } = await draw(ai, board, [{ type: 'frame', ref: 'f' }, { type: 'note', ref: 'n', title: 'N', in: 'f', near: { item: e.id } }]);
    expect(notes![0]).toContain('could not be put near');
  });

  it('stay out of the slide beside the one they are put near', async () => {
    const { ai, board } = await blank('en');
    const { by: { f, g } } = await draw(ai, board, [{ type: 'frame', ref: 'f', x: 0, y: 0 }, { type: 'frame', ref: 'g', x: 1056, y: 0 }]);
    const { by, overlaps } = await draw(ai, board, [{ type: 'note', ref: 'n', title: 'About one', near: { item: f.id } }, { type: 'frame', ref: 'h', near: { item: f.id } }]);
    const now = await stored(ai, board);
    expect(now[by.n.id].frame).toBeNull();
    expect(by.h.box).not.toEqual(g.box);
    expect(overlaps).toBeUndefined();
  });

  it('make a frame larger, and it is said what that covers', async () => {
    const { ai, board } = await blank('en');
    const { by: { f, g } } = await draw(ai, board, [{ type: 'frame', ref: 'f', x: 0, y: 0 }, { type: 'frame', ref: 'g', x: 0, y: 612 }]);
    const { notes, overlaps } = await draw(ai, board, Array.from({ length: 10 }, (_, i) => ({ type: 'note', title: `${i}`, in: f.id })));
    expect(notes![0]).toContain(`The frame "${f.id}" grew to`);
    expect(overlaps).toContain(`frame ${f.id} and frame ${g.id}`);
  });

  it('make every frame around theirs larger', async () => {
    const { ai, board } = await blank('en');
    const { by } = await draw(ai, board, [{ type: 'frame', ref: 'o', x: 0, y: 0, w: 960, h: 540 }, { type: 'frame', ref: 'i', in: 'o' }, { type: 'note', in: 'i', title: 'N' }]);
    for (let i = 0; i < 3; i++) await draw(ai, board, Array.from({ length: 4 }, () => ({ type: 'note', title: 'N', in: by.i.id })));
    const now = await stored(ai, board);
    const [o, i] = [now[by.o.id], now[by.i.id]];
    expect(i.h).toBeGreaterThan(540);
    expect(inside([i.x, i.y, i.w, i.h], [o.x, o.y, o.w, o.h])).toBe(true);
  });

  it('keep a new frame above the one it lies in', async () => {
    const { ai, board } = await blank('en');
    const { by: { o } } = await draw(ai, board, [{ type: 'frame', ref: 'o', fill: 'blue', x: 0, y: 0 }]);
    const { by } = await draw(ai, board, [{ type: 'frame', ref: 'i', in: o.id }, { type: 'note', ref: 'n', title: 'N', in: 'i' }, { type: 'frame', ref: 'p', x: 500, y: 200, w: 300, h: 200 }]);
    let now = await stored(ai, board);
    expect(now[by.i.id].z > now[o.id].z).toBe(true);
    // Drawn inside the slide without a word about it, it belongs there as well.
    expect(now[by.p.id].frame).toBe(o.id);
    await edit(ai, board, { id: by.n.id, x: by.n.box[0] + 3 });
    now = await stored(ai, board);
    expect(now[by.n.id].frame).toBe(by.i.id);
    // In one call as well, whichever is named first.
    const one = await draw(ai, board, [{ type: 'frame', ref: 'i', in: 'o' }, { type: 'frame', ref: 'o' }, { type: 'note', title: 'N', in: 'i' }]);
    now = await stored(ai, board);
    expect(now[one.by.i.id].z > now[one.by.o.id].z).toBe(true);
  });

  it('may be arrows, which nothing can be put near', async () => {
    const { ai, board } = await blank('en');
    const two = [{ type: 'shape', ref: 'a', title: 'A' }, { type: 'shape', ref: 'b', title: 'B' }, { type: 'arrow', ref: 'ab', from: 'a', to: 'b' }];
    const { by } = await draw(ai, board, [...two, { type: 'frame', ref: 'f', contains: ['a', 'b', 'ab'] }]);
    expect((await stored(ai, board))[by.ab.id].frame).toBe(by.f.id);
    expect(await ai.refused('draw', { board, items: [...two, { type: 'text', text: 'why', near: { item: 'ab' } }] })).toContain('is an arrow of this call');
    expect(await ai.refused('draw', { board, items: [...two, { type: 'text', ref: 'ab', text: 'x' }] })).toContain('Two items are called "ab"');
    expect(await ai.refused('draw', { board, items: [{ type: 'arrow', in: by.f.id, points: [[8000, 2000], [8200, 2000]] }] })).toContain('does not lie inside the frame');
  });

  it('give a legend the room it needs', async () => {
    const { ai, board } = await blank('en');
    const { by, overlaps } = await draw(ai, board, [
      { type: 'frame', ref: 'f', title: 'Key' }, { type: 'legend', ref: 'l', in: 'f' }, { type: 'legend', ref: 'k' }, { type: 'note', ref: 'below', title: 'N', near: { item: 'k', side: 'below' } },
      ...['done', 'ready', 'progress', 'blocked'].map((status, i) => ({ type: 'shape', ref: status, title: status, status, x: i * 300, y: 3000 })),
      { type: 'arrow', from: 'done', to: 'ready' }, { type: 'arrow', from: 'ready', to: 'blocked', kind: 'return' },
    ]);
    expect(by.l.box[3]).toBeGreaterThan(80);
    expect(inside(by.l.box, by.f.box)).toBe(true);
    expect(by.below.box[1]).toBeGreaterThan(by.k.box[1] + by.k.box[3]);
    expect(overlaps).toBeUndefined();
  });
});

it('puts a stroke where x and y say, and things near others that come later in the list', async () => {
  const { ai, board } = await blank('en');
  const { by } = await draw(ai, board, [
    { type: 'shape', ref: 'a', title: 'A' }, { type: 'text', ref: 'c', text: 'C', near: { item: 'b', side: 'above' } }, { type: 'shape', ref: 'b', title: 'B', near: { item: 'a', side: 'below' } },
    { type: 'pen', ref: 'p', x: 500, y: 700, points: [[0, 0], [50, 50]] },
  ]);
  expect(by.b.box[0]).toBe(by.a.box[0]);
  expect(by.b.box[1]).toBeGreaterThan(by.a.box[1]);
  expect(by.p.box).toEqual([500, 700, 50, 50]);
  // Two that wait for each other still get a place.
  const { items } = await draw(ai, board, [{ type: 'note', ref: 'x', title: 'X', near: { item: 'y' } }, { type: 'note', ref: 'y', title: 'Y', near: { item: 'x' } }]);
  expect(items[0].box).not.toEqual(items[1].box);
});
