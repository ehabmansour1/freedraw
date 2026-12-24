import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { resolveLine } from '@/engine/connect';
import type { LineEl, NoteEl, PenEl, ShapeEl, TableEl } from '@/engine/types';
import { blank, draw, inside, stored, type Assistant, type Placed } from './mcp-kit';
import { freshDatabase } from './server-kit';

/** Drawing, editing and arranging through the tools of the MCP server: what an AI app cannot see for itself has to come out right. */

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

describe('slides', () => {
  it.each(['ar', 'en'] as const)('keep what is on them when they get another order, %s', async (language) => {
    const { ai, board } = await blank(language);
    const { by } = await draw(ai, board, ['A', 'B', 'C'].flatMap((t) => [
      { type: 'frame', ref: `f${t}`, title: t, w: 320, h: 300 }, { type: 'note', ref: `n${t}`, title: t, in: `f${t}` },
    ]));
    const { items } = await ai.call('arrange_items', { board, action: 'in_order', items: ['C', 'A', 'B'].map((t) => by[`f${t}`].id) });
    expect(new Set(items.map((i: Placed) => i.box[1])).size).toBe(1);
    const now = await stored(ai, board);
    for (const t of ['A', 'B', 'C']) {
      const [frame, note] = [now[by[`f${t}`].id], now[by[`n${t}`].id]];
      expect(note.frame, t).toBe(frame.id);
      expect(inside([note.x, note.y, note.w, note.h], [frame.x, frame.y, frame.w, frame.h]), t).toBe(true);
    }
    expect((await ai.call('turn_slide', { board })).slides.map((s: { title: string }) => s.title).join('')).toBe('CAB');
  });

  it('get their name from the largest words on them when they have none', async () => {
    const { ai, board } = await blank('en');
    await draw(ai, board, [{ type: 'frame', ref: 'f' }, { type: 'text', text: 'Small', fontSize: 14, in: 'f' }, { type: 'text', text: 'The plan', fontSize: 40, in: 'f' }]);
    expect((await ai.call('turn_slide', { board })).slides).toMatchObject([{ title: 'The plan' }]);
  });
});

describe('new items', () => {
  it('are put in a frame at the place that was asked for, from the right on an Arabic board', async () => {
    const { ai, board } = await blank('ar');
    const { by, overlaps } = await draw(ai, board, [
      { type: 'frame', ref: 'f', title: 'مرحلة', x: 1000, y: 500, w: 700, h: 400 },
      { type: 'shape', ref: 'a', title: 'أول', in: 'f' }, { type: 'shape', ref: 'b', title: 'ثانٍ', in: 'f' },
    ]);
    expect(by.f.box.slice(0, 2)).toEqual([1000, 500]);
    expect(by.a.box[0]).toBeGreaterThan(by.b.box[0]);
    for (const i of ['a', 'b']) expect(inside(by[i].box, by.f.box), i).toBe(true);
    expect(overlaps).toBeUndefined();
  });

  it('stand beside each other in a new frame when that was asked for', async () => {
    const { ai, board } = await blank('en');
    const { by } = await draw(ai, board, [
      { type: 'frame', ref: 'f' }, { type: 'shape', ref: 'a', title: 'A', in: 'f' },
      { type: 'note', ref: 'b', title: 'B', in: 'f', near: { item: 'a', side: 'below' } }, { type: 'note', ref: 'c', title: 'C', near: { item: 'f', side: 'below' } },
    ]);
    expect(by.b.box[1]).toBeGreaterThan(by.a.box[1] + by.a.box[3]);
    expect(by.b.box[0] + by.b.box[2] / 2).toBeCloseTo(by.a.box[0] + by.a.box[2] / 2, -1);
    expect(inside(by.b.box, by.f.box)).toBe(true);
    expect(by.c.box[1]).toBeGreaterThan(by.f.box[1] + by.f.box[3]);
  });

  it('never belong to a frame they do not lie in', async () => {
    const { ai, board } = await blank('en');
    const refused = await ai.refused('draw', { board, items: [{ type: 'frame', ref: 'f', x: 2000, y: 0 }, { type: 'text', ref: 't', text: 'x', in: 'f', x: 20, y: 20 }] });
    expect(refused).toContain('counted on the board, not from the frame');
    expect(await ai.refused('draw', { board, items: [{ type: 'text', text: 'x', x: 20 }] })).toContain('both "x" and "y"');
    expect(await ai.refused('draw', { board, items: [{ type: 'text', text: ' ' }] })).toContain('needs "text"');
    expect(await stored(ai, board)).toEqual({});
  });

  it('make a frame that is there larger instead of leaving it', async () => {
    const { ai, board } = await blank('en');
    const { by: { f } } = await draw(ai, board, [{ type: 'frame', ref: 'f', x: 0, y: 0, w: 300, h: 200 }]);
    const { items } = await draw(ai, board, ['A', 'B', 'C'].map((title) => ({ type: 'note', title, in: f.id })));
    const frame = (await stored(ai, board))[f.id];
    for (const i of items) expect(inside(i.box, [frame.x, frame.y, frame.w, frame.h]), i.text).toBe(true);
  });

  it('stay near the drawing when something was lost far away', async () => {
    const { ai, board } = await blank('en');
    await draw(ai, board, [{ type: 'shape', title: 'A', x: 0, y: 0 }, { type: 'shape', title: 'B', x: 400, y: 0 }, { type: 'text', text: 'lost', x: 400_000, y: 0 }]);
    const { items: [next] } = await draw(ai, board, [{ type: 'shape', title: 'C' }]);
    expect(next.box[0]).toBeLessThan(2_000);
    expect((await ai.call('see_board', { board })).hint).toContain('far away');
  });

  it('are refused with words that help', async () => {
    const { ai, board } = await blank('en');
    const wrong = await ai.refused('draw', { board, items: [{ type: 'shape', ref: 'one', fill: 'greenish' }, { type: 'shape', title: 5, w: 'wide', roughness: 9, opacity: 1 }] });
    expect(wrong).toContain('items[0] ("one").fill: Use one of ink, red');
    expect(wrong).toMatch(/items\[1\]\.\w+/);
    expect(wrong).toContain('more');
    expect(wrong).toContain('Nothing was changed.');
    expect(wrong.length).toBeLessThan(600);
    expect(await ai.refused('draw', { board, items: [{ type: 'arrow', points: [[0, 0], [50, 50]], angle: 45 }] })).toContain('"angle" means nothing');
  });

  it('give a table the rows its words need, and a legend its height', async () => {
    const { ai, board } = await blank('en');
    const { items: [table, legend] } = await draw(ai, board, [
      { type: 'table', cells: [['Step', 'What happens'], ['1', 'A long description that needs several lines in a cell that is not very wide']] },
      { type: 'legend', w: 200 }, { type: 'shape', title: 'x', status: 'done' }, { type: 'shape', title: 'y', status: 'blocked' }, { type: 'note', title: 'z', status: 'ready' },
    ]);
    const el = (await stored(ai, board))[table.id] as TableEl;
    expect(el.rows[1]).toBeGreaterThan(el.rows[0]);
    expect(el.h).toBeCloseTo(el.rows[0] + el.rows[1], 3);
    expect(legend.box[3]).toBeGreaterThan(80);
    const { items: [read] } = await ai.call('read_board', { board, items: [legend.id] });
    expect(Object.keys(read.explains.statuses)).toEqual(['done', 'ready', 'blocked']);
    expect(read.explains.statuses.blocked.en).toBe('Waiting');
  });
});

describe('arrows', () => {
  const three = async () => {
    const { ai, board } = await blank('en');
    const { by } = await draw(ai, board, ['a', 'b', 'c'].map((ref, i) => ({ type: 'shape', ref, title: ref, x: i * 400, y: 0 })));
    return { ai, board, a: by.a.id, b: by.b.id, c: by.c.id };
  };
  const line = async (ai: Assistant, board: string, id: string) => (await stored(ai, board))[id] as LineEl;

  it('say what they run over, and can be led around it', async () => {
    const { ai, board, a, b, c } = await three();
    const { items: [arrow], crossings } = await draw(ai, board, [{ type: 'arrow', from: a, to: c }]);
    expect(crossings).toEqual([`arrow ${arrow.id} runs over shape ${b}`]);
    const led = await ai.call('edit_items', { board, changes: [{ id: arrow.id, points: [[490, -200]], label: 'around', label_at: 0.25 }] });
    expect(led.crossings).toBeUndefined();
    expect(await line(ai, board, arrow.id)).toMatchObject({ labelAt: 0.25, start: { id: a }, end: { id: c } });
    expect((await line(ai, board, arrow.id)).pts).toHaveLength(6);
    await ai.call('edit_items', { board, changes: [{ id: arrow.id, points: null }] });
    expect((await line(ai, board, arrow.id)).pts).toHaveLength(4);
    await ai.call('edit_items', { board, changes: [{ id: arrow.id, from_side: 'top', to_side: 'start' }] });
    expect(await line(ai, board, arrow.id)).toMatchObject({ start: { fx: 0.5, fy: 0 }, end: { fx: 0, fy: 0.5 } });
    expect(await ai.refused('edit_items', { board, changes: [{ id: arrow.id, x: 5 }] })).toContain('hangs on two items');
  });

  it('keep their bends beside what moves, and lose them when they go elsewhere', async () => {
    const { ai, board, a, b, c } = await three();
    const { items: [arrow] } = await draw(ai, board, [{ type: 'arrow', from: a, to: c, points: [[490, -200]] }]);
    const middle = async () => {
      const el = await line(ai, board, arrow.id);
      return [el.x + el.pts[2], el.y + el.pts[3]].map(Math.round);
    };
    expect(await middle()).toEqual([490, -200]);
    await ai.call('arrange_items', { board, action: 'move', items: [a, c], by: { dx: 0, dy: 1000 } });
    expect(await middle()).toEqual([490, 800]);
    await ai.call('edit_items', { board, changes: [{ id: c, y: 1200 }] });
    expect(await middle()).toEqual([490, 900]);
    await ai.call('edit_items', { board, changes: [{ id: arrow.id, to: b }] });
    const moved = await line(ai, board, arrow.id);
    expect([moved.pts.length, moved.bend, moved.end!.id]).toEqual([4, 0, b]);
  });

  it.each([['bottom', 1], ['top', -1]] as const)('go around the items they leave and enter at the %s, in both directions', async (side, out) => {
    const { ai, board, a, b } = await three();
    const there = { type: 'arrow', from_side: side, to_side: side };
    const { items } = await draw(ai, board, [{ type: 'arrow', from: a, to: b }, { ...there, from: a, to: b }, { ...there, from: b, to: a }]);
    const { items: [plain] } = await draw(ai, board, [{ type: 'arrow', from: b, to: a }]);
    await ai.call('edit_items', { board, changes: [{ id: plain.id, from_side: side, to_side: side }] });
    const now = await stored(ai, board);
    const reach = [items[1], items[2], plain].map(({ id }) => {
      const ys = resolveLine(now[id] as LineEl, (one) => now[one]).points.map((p) => p.y);
      const edge = side === 'top' ? now[a].y : now[a].y + now[a].h;
      expect(Math.min(...ys.map((y) => (y - edge) * out)), id).toBeGreaterThan(-1);
      return Math.max(...ys.map((y) => (y - edge) * out));
    });
    expect(Math.min(...reach)).toBeGreaterThan(20);
    expect(Math.abs(reach[0] - reach[1])).toBeGreaterThan(20);
    expect((now[items[0].id] as LineEl).bend).toBe(0);
  });

  it('stay where they were drawn when they are let go', async () => {
    const { ai, board, a, b } = await three();
    const { items: [arrow] } = await draw(ai, board, [{ type: 'arrow', from: a, to: b }]);
    await ai.call('edit_items', { board, changes: [{ id: arrow.id, to: null }] });
    const el = await line(ai, board, arrow.id);
    expect(el).toMatchObject({ start: { id: a }, end: null });
    // It ended a little before the second shape.
    expect(el.x + el.pts[2]).toBeGreaterThan(370);
    expect(el.x + el.pts[2]).toBeLessThan(400);
  });

  it('go with what they connected, unless one end is still held', async () => {
    const { ai, board, a, b, c } = await three();
    const { items: [ab, bc] } = await draw(ai, board, [{ type: 'arrow', from: a, to: b }, { type: 'arrow', from: b, to: c }]);
    expect(await ai.call('delete_items', { board, items: [a, b] })).toMatchObject({ deleted: 3, left: 2, loose_arrows: [bc.id] });
    expect(await stored(ai, board)).not.toHaveProperty(ab.id);
  });
});

describe('changing items', () => {
  it('leaves everything alone that was not named', async () => {
    const { ai, board } = await blank('en');
    const { items } = await draw(ai, board, [
      { type: 'shape', title: 'One', x: 0, y: 0, badge: { text: '3', status: 'ready' } }, { type: 'note', title: 'Two', x: 400, y: 0 },
      { type: 'table', cells: [['a', 'b'], ['1', '2'], ['3', '4']], x: 800, y: 0 }, { type: 'pen', points: [[0, 400], [80, 480]] },
    ]);
    const [shape, note, table, pen] = items.map((i) => i.id);
    const answer = await ai.call('edit_items', {
      board,
      changes: [
        { id: shape, w: 260, badge: { text: '4' } }, { id: note, w: 300, h: 10, body: 'Some more words in here' }, { id: table, h: 400 },
        { id: pen, mode: 'reed', points: [[0, 400], [50, 450], [100, 400]] },
      ],
    });
    expect(answer.items[0].box).toEqual([0, 0, 260, items[0].box[3]]);
    expect(answer.notes).toEqual([expect.stringContaining(`"${note}" is `)]);
    const now = await stored(ai, board);
    expect((now[shape] as ShapeEl).badge).toMatchObject({ status: 'ready', text: { en: '4' }, pos: 'te' });
    expect((now[note] as NoteEl).title.en).toBe('Two');
    expect(now[table].h).toBeCloseTo(400, 3);
    expect((now[table] as TableEl).rows.reduce((a, b) => a + b, 0)).toBeCloseTo(400, 3);
    expect(now[pen]).toMatchObject({ mode: 'reed', w: 100, h: 50 });
    expect((now[pen] as PenEl).pts).toHaveLength(9);
    await ai.call('edit_items', { board, changes: [{ id: shape, badge: { corner: 'bottom_start' } }] });
    expect(((await stored(ai, board))[shape] as ShapeEl).badge).toMatchObject({ status: 'ready', text: { en: '4' }, pos: 'bs' });
  });

  it('moves, copies and orders groups as a whole, and tells which copy is which', async () => {
    const { ai, board } = await blank('en');
    const { by } = await draw(ai, board, ['a', 'b', 'c'].map((ref, i) => ({ type: 'shape', ref, title: ref, x: i * 300, y: 0 })));
    const [a, b, c] = [by.a.id, by.b.id, by.c.id];
    await ai.call('arrange_items', { board, action: 'group', items: [a, b] });
    const { items } = await ai.call('arrange_items', { board, action: 'move', items: [a], by: { dx: 0, dy: 500 } });
    expect(items.map((i: Placed) => i.box[1])).toEqual([500, 500]);
    const copied = await ai.call('arrange_items', { board, action: 'duplicate', items: [b] });
    expect(copied.items.map((i: Placed) => i.copy_of).sort()).toEqual([a, b].sort());
    expect(copied.overlaps).toBeUndefined();
    await ai.call('arrange_items', { board, action: 'in_order', items: [a, c] });
    const now = await stored(ai, board);
    expect(now[b].x - now[a].x).toBe(300);
    expect([now[a].y, now[b].y, now[c].y]).toEqual([0, 0, 500]);
  });

  it('copies a frame with what is in it to a free place, and deletes it with its contents', async () => {
    const { ai, board } = await blank('ar');
    const { by } = await draw(ai, board, [{ type: 'frame', ref: 'f', title: 'مرحلة' }, { type: 'note', ref: 'n', title: 'فكرة', in: 'f' }]);
    const { items, overlaps } = await ai.call('arrange_items', { board, action: 'duplicate', items: [by.f.id] });
    expect(overlaps).toBeUndefined();
    const copyOf = Object.fromEntries(items.map((i: Placed) => [i.copy_of, i.id]));
    const now = await stored(ai, board);
    expect(now[copyOf[by.n.id]].frame).toBe(copyOf[by.f.id]);
    expect(now[copyOf[by.f.id]].x).toBeLessThan(now[by.f.id].x);
    expect(await ai.call('delete_items', { board, items: [copyOf[by.f.id]], with_contents: true })).toMatchObject({ deleted: 2, left: 2 });
    expect(await ai.call('delete_items', { board, items: [by.f.id] })).toMatchObject({ deleted: 1, left: 1 });
  });
});

describe('answers', () => {
  it('tell the words that the board shows', async () => {
    const { ai, board } = await blank('en');
    const { items } = await draw(ai, board, [{ type: 'shape', title: { ar: 'طلب', en: 'Request' } }]);
    expect(items[0].text).toBe('Request');
  });

  it('stay short, however much was drawn or is on the board', async () => {
    const { ai, board } = await blank('en');
    const { items } = await draw(ai, board, Array.from({ length: 300 }, (_, i) => ({ type: 'text', text: `${i} ${'word '.repeat(12)}` })));
    expect(items).toHaveLength(300);
    expect(JSON.stringify(items).length).toBeLessThan(24_100);
    const cells = Array.from({ length: 200 }, (_, r) => Array.from({ length: 10 }, (_, c) => `cell ${r}.${c} with some words`));
    const { items: [table] } = await draw(ai, board, [{ type: 'table', cells }]);
    const parts: unknown[] = [];
    for (let first_row: number | undefined = 0; first_row !== undefined; ) {
      const { items: [item] } = await ai.call('read_board', { board, items: [table.id], first_row });
      expect(JSON.stringify(item).length).toBeLessThan(16_000);
      expect(item.rows).toBe(200);
      parts.push(...item.cells);
      first_row = item.next_row;
    }
    expect(parts).toEqual(cells.map((row) => row.map((en) => ({ en }))));
    const { item } = await ai.call('edit_table', { board, table: table.id, steps: [{ do: 'set_cell', row: 0, column: 0, text: 'x' }] });
    expect(item.next_row).toBeGreaterThan(0);
  });

  it('complain about ids that are not there', async () => {
    const { ai, board } = await blank('en');
    const { items: [text] } = await draw(ai, board, [{ type: 'text', text: 'x' }]);
    expect(await ai.refused('read_board', { board, items: [text.id, 'gone'] })).toContain('no item "gone"');
    expect(await ai.refused('read_board', { board, frame: text.id })).toContain('no frame');
    expect(await ai.refused('download_board', { board, format: 'png', items: ['gone'] })).toContain('no item "gone"');
    expect(await ai.refused('see_board', { board, version: 'gone' })).toContain('no version "gone"');
  });
});
