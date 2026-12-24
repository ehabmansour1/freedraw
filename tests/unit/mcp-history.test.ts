import { eq, like } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { El, LineEl, ShapeEl } from '@/engine/types';
import type { SyncInput } from '@/server/validate';
import { getDb } from '@/server/db';
import { KEEP } from '@/server/limits';
import { drawing, version } from '@/server/schema';
import { AiApp } from './ai-app';
import { Assistant, blank, connected, draw, stored } from './mcp-kit';
import { freshDatabase, shape, Visitor } from './server-kit';

/** What a person has is never lost, also when an app and a person are at it in the same moment. */

const jobs: Promise<unknown>[] = [];
vi.mock('@vercel/functions', () => ({ waitUntil: (job: Promise<unknown>) => void jobs.push(job) }));

/** Runs right before an app saves, once: there somebody else gets in between. */
const between = vi.hoisted(() => ({ run: null as null | (() => Promise<unknown>), pushes: [] as SyncInput[] }));
/** The same right after an app has read the board, and right before a version is stored. */
const reading = vi.hoisted(() => ({ run: null as null | (() => Promise<unknown>) }));
const storing = vi.hoisted(() => ({ run: null as null | (() => Promise<unknown>) }));
vi.mock('@/server/versions', async (original) => {
  const real = await original<typeof import('@/server/versions')>();
  return {
    ...real,
    snapshotStatements: async (...args: Parameters<typeof real.snapshotStatements>) => {
      const statements = await real.snapshotStatements(...args);
      const { run } = storing;
      storing.run = null;
      await run?.();
      return statements;
    },
  };
});
vi.mock('@/server/access', async (original) => {
  const real = await original<typeof import('@/server/access')>();
  return {
    ...real,
    openBoard: async (...args: Parameters<typeof real.openBoard>) => {
      const { run } = reading;
      reading.run = null;
      if (run) {
        // The board is read in pieces at the same time. Those are through by then.
        await new Promise((resolve) => setTimeout(resolve, 150));
        await run();
      }
      return real.openBoard(...args);
    },
  };
});
vi.mock('@/server/sync', async (original) => {
  const real = await original<typeof import('@/server/sync')>();
  return {
    ...real,
    syncBoard: async (...args: Parameters<typeof real.syncBoard>) => {
      const [, , input] = args;
      if (input.client.startsWith('ai-') && input.push) {
        between.pushes.push(input);
        const { run } = between;
        between.run = null;
        await run?.();
      }
      return real.syncBoard(...args);
    },
  };
});

let cleanUp: () => Promise<void>;
beforeAll(async () => {
  cleanUp = await freshDatabase();
});
afterAll(async () => {
  await Promise.all(jobs);
  await cleanUp();
});
beforeEach(() => {
  between.run = null;
  between.pushes = [];
});

/** A board of a person with one shape on it. */
async function theirs() {
  const ai = await connected();
  const board = await ai.person.board('لوحة');
  await ai.person.sync(board, { elements: [shape('mine')], push: 'p1' });
  return { ai, board };
}

/** The person changes something, as their open browser does. */
async function person(ai: Assistant, board: string, id: string, change: Partial<ShapeEl>) {
  const now = (await stored(ai, board))[id] as ShapeEl;
  const { data } = await ai.person.sync(board, { elements: [{ ...now, ...change, version: now.version + 1, nonce: now.nonce + 1 } as El], push: `p${now.version}-${now.nonce}` });
  expect(data.accepted!.elements).toEqual([id]);
}

const titlesOf = async (ai: Assistant, board: string): Promise<string[]> => {
  const { versions } = await ai.call('list_versions', { board });
  return Promise.all(versions.map(async (v: { id: string }) => {
    const { data } = await ai.person.call<{ elements: ShapeEl[] }>('GET', `/api/drawings/${board}/versions/${v.id}`);
    return data.elements.map((el) => el.title?.ar).join();
  }));
};

describe('a person who changes the same thing at the same moment', () => {
  it('finds their own words in the history', async () => {
    const { ai, board } = await theirs();
    between.run = () => person(ai, board, 'mine', { title: { ar: 'من الشخص', en: 'Box' } });
    await ai.call('edit_items', { board, changes: [{ id: 'mine', title: { ar: 'من التطبيق' } }] });
    expect((await stored(ai, board)).mine).toMatchObject({ title: { ar: 'من التطبيق' } });
    expect(await titlesOf(ai, board)).toEqual(['من الشخص', 'مربّع']);
  });

  it('is noticed the next time, too, when both changes fit together', async () => {
    const { ai, board } = await theirs();
    between.run = () => person(ai, board, 'mine', { x: 900 });
    await draw(ai, board, [{ type: 'text', text: 'beside it' }]);
    expect(await titlesOf(ai, board)).toHaveLength(1);
    await ai.call('delete_items', { board, items: ['mine'] });
    expect(await titlesOf(ai, board)).toHaveLength(2);
  });

  it('keeps their settings, and the app gets its own as well', async () => {
    const { ai, board } = await theirs();
    const names = { done: { ar: 'خلص', en: 'All done' } };
    between.run = () => ai.person.sync(board, { settings: { baseLang: 'ar', paper: 'dots', statusNames: names }, push: 's1' });
    await ai.call('update_board', { board, paper: 'grid', title: 'جديد' });
    expect((await ai.person.sync(board, {})).data).toMatchObject({ title: 'جديد', settings: { paper: 'grid', statusNames: names } });

    between.run = () => ai.person.sync(board, { title: 'من الشخص', settings: { baseLang: 'ar', paper: 'plain', statusNames: names }, push: 's2' });
    await ai.call('update_board', { board, title: 'من التطبيق', status_names: { ready: { ar: 'يلا' } } });
    const { title, settings } = (await ai.person.sync(board, {})).data;
    expect(title).toBe('من التطبيق');
    expect(settings).toMatchObject({ paper: 'plain', statusNames: { ...names, ready: { ar: 'يلا' } } });
  });
});

describe('several calls of one app at the same moment', () => {
  it('are one turn, however many there are', async () => {
    const { ai, board } = await theirs();
    for (let round = 0; round < 4; round++) {
      await Promise.all([0, 1, 2].map((i) => draw(ai, board, [{ type: 'text', text: `${round}/${i}`, x: i * 300, y: round * 200 }])));
    }
    expect(Object.keys(await stored(ai, board))).toHaveLength(13);
    expect(await titlesOf(ai, board)).toEqual(['مربّع']);
  });

  it('still notice what the person does in between', async () => {
    const { ai, board } = await theirs();
    await Promise.all([0, 1].map((i) => draw(ai, board, [{ type: 'text', text: `${i}`, x: i * 300, y: 500 }])));
    await person(ai, board, 'mine', { title: { ar: 'ثانٍ', en: '' } });
    await Promise.all([2, 3].map((i) => draw(ai, board, [{ type: 'text', text: `${i}`, x: i * 300, y: 500 }])));
    const kept = await titlesOf(ai, board);
    // Two calls may both find it, and then both keep it. It is there in any case.
    expect(kept.length).toBeGreaterThanOrEqual(2);
    expect(kept.some((titles) => titles.includes('ثانٍ'))).toBe(true);
  });
});

it('remembers what an app deleted, however much both work on after that', async () => {
  const { ai, board } = await theirs();
  await ai.person.sync(board, { elements: [shape('precious', { title: { ar: 'ثمين', en: '' } })], push: 'p9' });
  await ai.call('delete_items', { board, items: ['precious'] });
  // Another app of the same person takes turns with the first one, and nobody else does anything.
  const second = await Assistant.connect(ai.person, { app: await AiApp.register('Second') });
  for (let i = 0; i < 4; i++) for (const app of [second, ai]) await draw(app, board, [{ type: 'text', text: `${i}` }]);
  expect(await titlesOf(ai, board)).toEqual(['مربّع,ثمين']);
  for (let i = 0; i < 5; i++) {
    await person(ai, board, 'mine', { x: 1000 + i });
    await draw(ai, board, [{ type: 'text', text: `later ${i}` }]);
  }
  const db = await getDb();
  const now = Date.now();
  await db.insert(version).values(Array.from({ length: KEEP.versions }, (_, i) => ({
    id: `more${i}`, drawingId: board, name: null, rev: 0, count: 1, createdAt: now - i, files: [], data: Buffer.alloc(1),
  })));
  await person(ai, board, 'mine', { x: 2000 });
  await draw(ai, board, [{ type: 'text', text: 'last' }]);
  await db.delete(version).where(like(version.id, 'more%'));
  expect(await titlesOf(ai, board)).toContain('مربّع,ثمين');
});

it('keeps a state again when another version got in between', async () => {
  const { ai, board } = await theirs();
  const db = await getDb();
  // Somebody else has just made a version of an older state, so the first attempt stores nothing.
  storing.run = () => db.update(drawing).set({ snapshotAt: Date.now() + 5 }).where(eq(drawing.id, board));
  await ai.call('delete_items', { board, items: ['mine'] });
  expect(storing.run).toBeNull();
  expect(await titlesOf(ai, board)).toEqual(['مربّع']);
});

it('leaves a title alone that the person is writing at this moment', async () => {
  const { ai, board } = await theirs();
  reading.run = () => ai.person.sync(board, { title: 'مشروع', push: 't1' });
  await draw(ai, board, [{ type: 'text', text: 'x' }]);
  expect(reading.run).toBeNull();
  between.run = () => ai.person.sync(board, { title: 'مشروع البيت', push: 't2' });
  await draw(ai, board, [{ type: 'text', text: 'y' }]);
  expect((await ai.person.sync(board, {})).data.title).toBe('مشروع البيت');
});

it('keeps what the person had while an app fills the history with its own work', async () => {
  const { ai, board } = await theirs();
  await draw(ai, board, [{ type: 'text', text: 'one' }]);
  const { versions: [first] } = await ai.call('list_versions', { board });
  const db = await getDb();
  expect(await db.select({ guard: version.guard }).from(version).where(eq(version.id, first.id))).toEqual([{ guard: true }]);
  // Everything in one hour, so no rule about hours or days speaks for the first one.
  const now = Date.now();
  await db.update(version).set({ createdAt: now - 2000 }).where(eq(version.id, first.id));
  await db.insert(version).values(Array.from({ length: KEEP.versions + 10 }, (_, i) => ({
    id: `own${i}`, drawingId: board, name: null, rev: 0, count: 1, createdAt: now - 1000 - i, files: [], data: Buffer.alloc(1),
  })));
  await db.insert(version).values({ id: 'before', drawingId: board, name: null, rev: 0, count: 1, createdAt: now - 3000, files: [], data: Buffer.alloc(1) });
  await person(ai, board, 'mine', { x: 700 });
  await draw(ai, board, [{ type: 'text', text: 'two' }]);
  const left = (await db.select({ id: version.id }).from(version).where(eq(version.drawingId, board))).map((v) => v.id);
  expect(left).toHaveLength(KEEP.versions);
  expect(left).toContain(first.id);
});

it('makes room before it fills it: what goes is saved first', async () => {
  const { ai, board } = await blank('en');
  const texts = (word: string, count: number) => Array.from({ length: count }, (_, i) => ({ type: 'text', text: `${word}${i}`, x: (i % 20) * 200, y: Math.floor(i / 20) * 100 }));
  for (let i = 0; i < 3; i++) await draw(ai, board, texts('old', 100));
  const { version: old } = await ai.call('save_version', { board, name: 'Old' });
  const { items } = await ai.call('read_board', { board, limit: 200 });
  await ai.call('delete_items', { board, items: items.map((i: { id: string }) => i.id) });
  for (let i = 0; i < 3; i++) await draw(ai, board, texts('new', 100));
  between.pushes = [];
  await ai.call('restore_version', { board, version: old.id });
  const order = between.pushes.flatMap((p) => (p.elements ?? []) as { el: El }[]).map(({ el }) => el.deleted);
  expect(order.filter(Boolean).length).toBeGreaterThanOrEqual(300);
  expect(order.indexOf(false)).toBe(order.lastIndexOf(true) + 1);
});

describe('a board in the trash', () => {
  it('stays there when it was put there while an app was at it', async () => {
    const { ai, board } = await theirs();
    between.run = () => ai.person.raw('PATCH', `/api/drawings/${board}`, { trashed: true });
    expect(await ai.refused('draw', { board, items: [{ type: 'text', text: 'late' }] })).toContain('freedraw_restore_board');
    expect((await ai.call('list_boards', { filter: 'trash' })).boards).toHaveLength(1);
    // A person who draws on it does bring it back: editing beats deleting.
    await ai.person.sync(board, { elements: [shape('mine2')], push: 'p5' });
    expect((await stored(ai, board)).mine2).toBeDefined();
  });

  it('is closed: nothing gets out, and nothing changes', async () => {
    const { ai, board } = await theirs();
    const { download_link } = await ai.call('download_board', { board, format: 'svg' });
    expect((await new Visitor().raw('GET', download_link)).status).toBe(200);
    await ai.call('share_board', { board, mode: 'view' });
    await ai.call('trash_board', { board });
    const res = await new Visitor().raw('GET', download_link);
    expect([res.status, (await res.json()).error]).toEqual([422, expect.stringContaining('in the trash')]);
    expect(await ai.refused('download_board', { board, format: 'svg' })).toContain('freedraw_restore_board');
    expect(await ai.refused('share_board', { board, mode: 'edit' })).toContain('freedraw_restore_board');
    expect(await ai.refused('draw', { board, items: [{ type: 'text', text: 'x' }] })).toContain('freedraw_restore_board');
    // Closing the link is always possible.
    expect(await ai.call('share_board', { board, mode: 'off' })).toEqual({ sharing: 'off' });
    await ai.call('restore_board', { board });
    expect((await new Visitor().raw('GET', download_link)).status).toBe(200);
  });
});

it('shows where to look, but leaves the first slide of a presentation free', async () => {
  const { ai, board } = await blank('en');
  const { items: [slide] } = await draw(ai, board, [{ type: 'frame', title: 'A' }]);
  await Promise.all(jobs);
  await ai.call('show_board', { board, items: [slide.id], as: 'presentation' });
  const peer = await ai.peer(board);
  expect(peer).toMatchObject({ cursor: null, selection: [] });
  expect(peer.look).toBeDefined();
  await ai.call('show_board', { board, items: [slide.id] });
  expect((await ai.peer(board)).cursor).not.toBeNull();
});

describe('things of another board', () => {
  it('bring the arrows between them, and the names of the statuses they use', async () => {
    const { ai, board } = await blank('en');
    const { by } = await draw(ai, board, [
      { type: 'shape', ref: 'a', title: 'A', status: 'done' }, { type: 'shape', ref: 'b', title: 'B' }, { type: 'shape', ref: 'c', title: 'C' },
      { type: 'arrow', ref: 'ab', from: 'a', to: 'b' }, { type: 'arrow', ref: 'bc', from: 'b', to: 'c' },
    ]);
    await ai.call('update_board', { board, status_names: { done: { en: 'Shipped' }, ready: { en: 'Next up' } } });
    const { board: other } = await ai.call('create_board', { title: 'Other', language: 'en' });
    await draw(ai, other, [{ type: 'shape', title: 'Here before', status: 'blocked' }]);
    const { items } = await ai.call('insert', { board: other, from_board: board, items: [by.a.id, by.b.id] });
    expect(items).toHaveLength(3);
    const lines = Object.values(await stored(ai, other)).filter((el): el is LineEl => el.type === 'line');
    expect(lines).toHaveLength(1);
    expect(items.map((i: { id: string }) => i.id)).toEqual(expect.arrayContaining([lines[0].start!.id, lines[0].end!.id]));
    const { settings } = (await ai.person.sync(other, {})).data;
    expect(settings.statusNames).toEqual({ done: expect.objectContaining({ en: 'Shipped' }) });
  });
});

it('tells the ids of all refs, also when the list of items is cut', async () => {
  const { ai, board } = await blank('en');
  const long = 'A rather long title that takes some room in the answer '.repeat(5);
  const { items, total, ids_of_refs } = await draw(ai, board, Array.from({ length: 100 }, (_, i) => ({ type: 'note', ref: `n${i}`, title: `${i} ${long}`, body: long })));
  const now = await stored(ai, board);
  if (total) expect(items.length + Object.keys(ids_of_refs!).length).toBe(100);
  else expect(items).toHaveLength(100);
  for (const id of [...items.map((i) => i.id), ...Object.values(ids_of_refs ?? {})]) expect(now).toHaveProperty(id);
});
