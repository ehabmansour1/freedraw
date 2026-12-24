import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eq, sql } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { El, ImageEl } from '@/engine/types';
import { closeDb, getDb } from '@/server/db';
import { KEEP, KEEP_RECEIPTS, MAX_BOARD_BYTES } from '@/server/limits';
import { runMigrations } from '@/server/migrate';
import { drawing, element, receipt, version } from '@/server/schema';
import type { VersionMeta } from '@/sync/types';
import { EVERY_TYPE, freshDatabase, shape, signUp, Visitor } from './server-kit';

// The real limits would need hundreds of megabytes to reach.
vi.mock('@/server/limits', async (original) => ({
  ...(await original<typeof import('@/server/limits')>()),
  MAX_BOARD_BYTES: 200_000,
  MAX_ACCOUNT_BYTES: 500_000,
  SLACK_BYTES: 2_000,
  KEEP: { deletions: 50, deletionBytes: 100_000, versions: 3, versionBytes: 1_000_000, newest: 1 },
  KEEP_WHEN_FULL: { deletions: 5, deletionBytes: 20_000, versions: 1, versionBytes: 10_000, newest: 1 },
  KEEP_RECEIPTS: 5,
}));

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

let cleanUp: () => Promise<void>;
let owner: Visitor;
let id: string;
beforeAll(async () => {
  cleanUp = await freshDatabase();
});
afterAll(() => cleanUp());
beforeEach(async () => {
  owner = await signUp('منى');
  id = await owner.board();
});
afterEach(() => {
  vi.useRealTimers();
});

const at = (ms: number) => vi.useFakeTimers({ toFake: ['Date'], now: ms });
/** An element of about so many bytes. */
const heavy = (name: string, bytes: number, change = {}) => shape(name, { title: { ar: 'x'.repeat(bytes), en: '' }, ...change });
const gone = (el: El): El => ({ ...el, version: el.version + 1, deleted: true });
const picture = (bytes: number) => {
  const data = new Uint8Array(bytes);
  data.set([0xff, 0xd8, 0xff]);
  return data;
};
const put = async (path: string, bytes: number, who = owner) =>
  (await who.raw('PUT', `/api/drawings/${id}/${path}`, picture(bytes))).status;

const row = async (board = id) => {
  const db = await getDb();
  return (await db.select().from(drawing).where(eq(drawing.id, board)))[0];
};
const truth = async (board = id) => {
  const db = await getDb();
  const { rows } = await db.run(sql`
    select (select coalesce(sum(length(cast(data as blob))), 0) from element where drawing_id = ${board})
      + (select coalesce(sum(length(data)), 0) from file where drawing_id = ${board})
      + (select coalesce(sum(length(data)), 0) from version where drawing_id = ${board})
      + (select coalesce(sum(length(data)), 0) from thumb where drawing_id = ${board}) as bytes`);
  return Number(rows[0].bytes);
};
const elements = async (board = id) => {
  const db = await getDb();
  return db.select({ id: element.id, deleted: element.deleted, data: element.data }).from(element).where(eq(element.drawingId, board));
};
const nameVersion = (name: string, who = owner) => who.call<{ item: VersionMeta; error: string }>('POST', `/api/drawings/${id}/versions`, { name });

describe('counting', () => {
  it('stays right through every kind of write', async () => {
    const start = Date.now();
    at(start);
    const check = async () => expect((await row()).bytes).toBe(await truth());
    await owner.sync(id, { elements: [shape('a', { title: { ar: 'نصّ عربي', en: '' } }), heavy('b', 3_000), shape('c')] });
    await check();
    expect((await row()).bytes).toBeGreaterThan(4_000);
    await owner.sync(id, { since: 1, elements: [heavy('b', 10, { version: 2 }), gone(shape('c')), shape('d')] });
    await check();
    for (const [path, bytes] of [['files/f1', 5_000], ['files/f1', 5_000], ['files/f2', 700], ['thumb', 900], ['thumb', 400]] as const) {
      expect(await put(path, bytes)).toBe(200);
      await check();
    }
    const { data } = await nameVersion('أولى');
    await nameVersion('ثانية');
    await check();
    const before = (await row()).bytes;
    expect((await owner.call('DELETE', `/api/drawings/${id}/versions/${data.item.id}`)).status).toBe(200);
    await check();
    expect((await row()).bytes).toBeLessThan(before);
    for (let i = 1; i <= KEEP.versions + 2; i++) {
      at(start + i * 11 * MINUTE);
      await owner.sync(id, { since: i + 1, elements: [heavy('d', i * 100, { version: i + 1 })] });
      await check();
    }
  });

  it('corrects itself with the next automatic version', async () => {
    const start = Date.now();
    at(start);
    await owner.sync(id, { elements: [shape('a')] });
    const db = await getDb();
    await db.update(drawing).set({ bytes: 0 }).where(eq(drawing.id, id));
    at(start + 11 * MINUTE);
    await owner.sync(id, { since: 1, elements: [shape('a', { version: 2 })] });
    expect((await row()).bytes).toBe(await truth());
  });
});

describe('the history', () => {
  it('keeps the first state of an hour rather than one of many from the same ten minutes', async () => {
    const day = Math.ceil(Date.now() / DAY) * DAY;
    // Every change keeps the state that the one before it had left.
    const times = [[0, 10, 0], [0, 10, 20], [2, 8, 5], [2, 8, 20], [2, 8, 35], [2, 8, 50], [2, 9, 2], [2, 9, 17]].map(([d, h, m]) => day + d * DAY + (h * 60 + m) * MINUTE);
    for (const [i, time] of times.entries()) {
      at(time);
      await owner.sync(id, { since: i, elements: [shape('a', { version: i + 1 })] });
    }
    const db = await getDb();
    const kept = await db.select({ at: version.createdAt }).from(version).where(eq(version.drawingId, id));
    expect(kept.map((v) => v.at).sort()).toEqual([times[0], times[2], times[6]]);
    expect((await row()).bytes).toBe(await truth());
  });
});

describe('deleted elements', () => {
  it('are not stored when nobody has ever seen them', async () => {
    const unseen = Array.from({ length: 30 }, (_, i) => heavy(`u${i}`, 1_000, { deleted: true }));
    const { status, data } = await owner.sync(id, { push: 'p1', elements: [...unseen, shape('a')] });
    expect(status).toBe(200);
    // The browser has to hear that they are done with, or it would send them for ever.
    expect(data.accepted?.elements.sort()).toEqual([...unseen, shape('a')].map((el) => el.id).sort());
    expect((await elements()).map((el) => el.id)).toEqual(['a']);
    const alone = await owner.sync(id, { since: 1, push: 'p2', elements: unseen });
    expect(alone.data).toMatchObject({ rev: 1, accepted: { elements: unseen.map((el) => el.id) } });
  });

  it('are forgotten early when there are too many, and never stand in the way of saving', async () => {
    let rev = 0;
    // Drawn and deleted again and again: four times what the board may take.
    for (let round = 0; round < 20; round++) {
      const batch = Array.from({ length: 4 }, (_, i) => heavy(`r${round}-${i}`, 10_000));
      const drawn = await owner.sync(id, { since: rev, elements: batch });
      expect(drawn.data.rejected).toBeUndefined();
      const deleted = await owner.sync(id, { since: rev + 1, elements: batch.map(gone) });
      expect(deleted.data.accepted?.elements).toHaveLength(4);
      rev += 2;
    }
    const board = await row();
    expect(board).toMatchObject({ rev: 40, count: 0, bytes: await truth() });
    expect(board.bytes).toBeLessThan(MAX_BOARD_BYTES);
    expect(board.purgedRev).toBeGreaterThan(20);
    // Whoever slept through that reads the board afresh, everybody else goes on.
    expect((await owner.sync(id, { client: 'tab-late', since: 2 })).data.reset).toBe(true);
    expect((await owner.sync(id, { since: 40 })).data.reset).toBeUndefined();
  });

  it('are thinned out with the automatic version, the newest stay', async () => {
    const start = Date.now();
    at(start);
    const many = Array.from({ length: KEEP.deletions + 20 }, (_, i) => shape(`e${String(i).padStart(3, '0')}`));
    await owner.sync(id, { elements: [...many, shape('stays')] });
    await owner.sync(id, { since: 1, elements: many.slice(0, 20).map(gone) });
    await owner.sync(id, { since: 2, elements: many.slice(20).map(gone) });
    at(start + 11 * MINUTE);
    await owner.sync(id, { since: 3, elements: [shape('stays', { version: 2 })] });
    expect((await elements()).filter((el) => el.deleted).map((el) => el.id).sort()).toEqual(many.slice(20).map((el) => el.id));
    expect((await row()).purgedRev).toBe(2);
  });
});

describe('a full board', () => {
  /** Leaves 10 bytes. */
  const fill = async () => {
    const { data } = await owner.sync(id, { elements: Array.from({ length: 18 }, (_, i) => heavy(`e${i}`, 10_000)) });
    expect(data.rejected).toBeUndefined();
    const rest = MAX_BOARD_BYTES - (await truth()) - JSON.stringify(shape('last', { title: { ar: '', en: '' } })).length - 10;
    await owner.sync(id, { since: 1, elements: [heavy('last', rest)] });
    expect(MAX_BOARD_BYTES - (await row()).bytes).toBe(10);
  };

  it('takes nothing more, but everything that makes it smaller or only moves something', async () => {
    await fill();
    const more = await owner.sync(id, { since: 2, elements: [heavy('new', 1_000), heavy('e0', 11_000, { version: 2 })] });
    expect(more.data).toMatchObject({ rev: 2, accepted: { elements: [] }, rejected: [{ id: 'new', code: 'limit' }, { id: 'e0', code: 'limit' }] });
    expect(await put('files/f1', 1_000)).toBe(413);
    expect((await nameVersion('x')).data).toEqual({ error: 'limit' });

    const moved = Array.from({ length: 5 }, (_, i) => heavy(`e${i}`, 10_000, { version: 2, x: 1234.5678, y: 8765.4321, w: 200.125 }));
    expect((await owner.sync(id, { since: 2, elements: moved })).data).toMatchObject({ rev: 3, accepted: { elements: moved.map((el) => el.id) } });
    const swap = [heavy('new', 4_000), heavy('e0', 5_000, { version: 3 }), gone(moved[1])];
    const swapped = (await owner.sync(id, { since: 3, elements: swap })).data;
    expect(swapped.rejected).toBeUndefined();
    expect(swapped.accepted?.elements).toHaveLength(3);
    expect((await row()).bytes).toBe(await truth());
  });

  it('lets a deletion through even when it says more than there is room for', async () => {
    await fill();
    const grown = gone(heavy('e3', 19_000));
    const { data } = await owner.sync(id, { since: 2, elements: [grown] });
    expect(data).toMatchObject({ rev: 3, accepted: { elements: ['e3'] } });
    const [stored] = (await elements()).filter((el) => el.id === 'e3');
    expect(stored.deleted).toBe(true);
    expect(stored.data.length).toBeLessThan(300);
    expect((await row()).count).toBe(18);
  });

  it('gives up old automatic versions before it refuses anything', async () => {
    const start = Date.now();
    at(start);
    // Letters without a pattern do not shrink when a version is packed.
    const noise = (n: number, seed: number) => Array.from({ length: n }, (_, i) => String.fromCharCode(0x4e00 + ((i * 7919 + seed * 104_729) ** 2 % 20_000))).join('');
    const big = (version: number) => shape('a', { version, title: { ar: noise(9_000, version), en: '' } });
    for (let i = 0; i < 4; i++) {
      at(start + i * 11 * MINUTE);
      await owner.sync(id, { since: i, elements: [big(i + 1)] });
    }
    const db = await getDb();
    const kept = async () => (await db.select({ id: version.id }).from(version).where(eq(version.drawingId, id))).length;
    expect(await kept()).toBe(3);
    const room = MAX_BOARD_BYTES - (await row()).bytes;
    const { data } = await owner.sync(id, { since: 4, elements: Array.from({ length: 10 }, (_, i) => heavy(`n${i}`, room / 10 + 500)) });
    expect(data.rejected).toBeUndefined();
    expect(await kept()).toBe(1);
    expect((await row()).bytes).toBe(await truth());
  });

  describe('with pictures', () => {
    const image = (n: number, change: Partial<ImageEl> = {}) => ({ ...EVERY_TYPE.find((el) => el.type === 'image'), id: `i${n}`, fileId: `p${n}`, ...change }) as ImageEl;
    const there = async (n: number) => (await owner.raw('GET', `/api/drawings/${id}/files/p${n}`)).status === 200;
    /** Draws until 10 bytes are left. */
    const fillUp = async (since: number) => {
      for (let i = 0; ; i++) {
        const rest = MAX_BOARD_BYTES - (await truth()) - JSON.stringify(shape(`e${i}`, { title: { ar: '', en: '' } })).length - 10;
        expect((await owner.sync(id, { since: since + i, elements: [heavy(`e${i}`, Math.min(rest, 15_000))] })).data.rejected).toBeUndefined();
        if (rest <= 15_000) return since + i + 1;
      }
    };

    it('gives the room of deleted pictures back after a day, although the last automatic version shows them', async () => {
      const start = Date.now();
      at(start);
      await owner.sync(id, { elements: [0, 1, 2, 3].map((n) => image(n)) });
      for (const n of [0, 1, 2, 3]) expect(await put(`files/p${n}`, 20_000)).toBe(200);
      at(start + 11 * MINUTE);
      await owner.sync(id, { since: 1, elements: [shape('a')] });
      const rev = await fillUp(2);
      await owner.sync(id, { since: rev, elements: [1, 2, 3].map((n) => gone(image(n))) });
      expect(await put('files/new', 20_000)).toBe(413);
      // Undo can still bring them back.
      expect(await there(1)).toBe(true);

      at(start + 2 * DAY);
      expect(await put('files/new', 20_000)).toBe(200);
      expect([await there(0), await there(1), await there(2)]).toEqual([true, false, false]);
      expect((await row()).bytes).toBe(await truth());
    });

    it('keeps a picture that was deleted a moment ago, also together with much else', async () => {
      const start = Date.now();
      at(start);
      const others = Array.from({ length: 12 }, (_, i) => shape(`o${i}`));
      await owner.sync(id, { elements: [image(1), ...others] });
      expect(await put('files/p1', 20_000)).toBe(200);
      const rev = await fillUp(1);
      const db = await getDb();
      await db.delete(version).where(eq(version.drawingId, id));

      at(start + 2 * DAY);
      await owner.sync(id, { since: rev, elements: [gone(image(1)), ...others.map(gone)] });
      expect(await put('files/new', 40_000)).toBe(413);
      const back = await owner.sync(id, { since: rev + 1, elements: [image(1, { version: 3 })] });
      expect(back.data.accepted?.elements).toEqual(['i1']);
      expect(await there(1)).toBe(true);
    });
  });

  it('that is far too big since before there was a limit still takes a push that makes it smaller', async () => {
    await owner.sync(id, { elements: [heavy('a', 10_000)] });
    const db = await getDb();
    await db.run(sql`insert into file (drawing_id, id, mime, data, created_at) values (${id}, 'old', 'image/webp', zeroblob(${MAX_BOARD_BYTES + 50_000}), ${Date.now()})`);
    await db.update(drawing).set({ bytes: await truth() }).where(eq(drawing.id, id));
    const { status, data } = await owner.sync(id, { since: 1, elements: [heavy('a', 5_000, { version: 2 }), heavy('b', 1_000)] });
    expect([status, data.accepted?.elements.sort()]).toEqual([200, ['a', 'b']]);
    expect((await owner.sync(id, { since: 2, elements: [heavy('c', 1_000)] })).data.rejected).toEqual([{ id: 'c', code: 'limit' }]);
  });

  it('is not overfilled by pushes and pictures that arrive at the same moment', async () => {
    // The local database answers at once. The real one takes its time, and others come in between.
    const { $client: client } = await getDb();
    const { batch } = client;
    client.batch = async (...args) => {
      const results = await batch.apply(client, args);
      await new Promise((resolve) => setTimeout(resolve, 10));
      return results;
    };
    const pushes = Array.from({ length: 12 }, (_, i) => owner.sync(id, { client: `tab-${i}`, elements: [1, 2].map((n) => heavy(`p${i}-${n}`, 19_000)) }));
    const pictures = Array.from({ length: 6 }, (_, i) => put(`files/f${i}`, 40_000));
    const [answers, statuses] = await Promise.all([Promise.all(pushes), Promise.all(pictures)]);
    client.batch = batch;
    for (const { status, data } of answers) if (status !== 200) expect([status, data]).toEqual([413, { error: 'limit' }]);
    for (const status of statuses) expect([200, 413]).toContain(status);
    const { bytes } = await row();
    expect(bytes).toBe(await truth());
    expect(bytes).toBeLessThanOrEqual(MAX_BOARD_BYTES + 2_000);
    expect(bytes).toBeGreaterThan(100_000);
  });
});

describe('a full account', () => {
  it('takes nothing more on any board, also not from guests, until something is deleted for good', async () => {
    const boards = [id, await owner.board(), await owner.board()];
    const load = (n: number) => Array.from({ length: n }, (_, i) => heavy(`e${i}`, 16_000));
    for (const [i, n] of [11, 11, 8].entries()) expect((await owner.sync(boards[i], { elements: load(n) })).data.rejected).toBeUndefined();
    const guest = new Visitor(await owner.share(boards[2], 'edit'));
    const more = { since: 1, elements: [heavy('new', 10_000)] };
    expect((await guest.sync(boards[2], more)).data.rejected).toEqual([{ id: 'new', code: 'limit' }]);
    expect(await put('files/f1', 10_000)).toBe(413);
    // Somebody else has room of their own.
    const other = await signUp('ليلى');
    expect((await other.sync(await other.board(), { elements: load(5) })).data.rejected).toBeUndefined();

    await owner.call('PATCH', `/api/drawings/${boards[1]}`, { trashed: true });
    expect((await guest.sync(boards[2], more)).data.rejected).toHaveLength(1);
    expect((await owner.call('DELETE', `/api/drawings/${boards[1]}`)).status).toBe(200);
    expect((await guest.sync(boards[2], more)).data.accepted).toEqual({ elements: ['new'] });
  });
});

describe('notes about pushes', () => {
  it('are kept for the newest browsers of a board', async () => {
    const start = Date.now();
    for (let i = 0; i < KEEP_RECEIPTS + 4; i++) {
      at(start + i);
      await owner.sync(id, { client: `tab-${i}`, push: `p${i}`, elements: [shape(`e${i}`)] });
    }
    const db = await getDb();
    const kept = await db.select({ client: receipt.client }).from(receipt).where(eq(receipt.drawingId, id));
    expect(kept.map((r) => r.client).sort()).toEqual(['tab-4', 'tab-5', 'tab-6', 'tab-7', 'tab-8']);
  });
});

// Opens a database of its own, so it comes last.
describe('the migration', () => {
  it('counts the boards that are there already and changes nothing else', async () => {
    await closeDb();
    const dir = mkdtempSync(join(tmpdir(), 'freedraw-migration-'));
    const url = process.env.FREEDRAW_DB;
    process.env.FREEDRAW_DB = `file:${join(dir, 'old.db').replace(/\\/g, '/')}`;
    cpSync('drizzle', join(dir, 'drizzle'), { recursive: true });
    const journal = join(dir, 'drizzle/meta/_journal.json');
    const { entries, ...rest } = JSON.parse(readFileSync(journal, 'utf8'));
    writeFileSync(journal, JSON.stringify({ ...rest, entries: entries.filter((e: { tag: string }) => e.tag < '0003') }));
    await runMigrations(join(dir, 'drizzle'));

    const db = await getDb();
    const board = (name: string) => sql`
      insert into drawing (id, owner_id, title, title_key, settings, count, created_at, updated_at, snapshot_at)
      values (${name}, 'u', 'لوحة', '', '{}', 1, 1, 2, 3)`;
    await db.run(sql`insert into user (id, name, email, created_at, updated_at) values ('u', 'م', 'a@example.com', 0, 0)`);
    await db.run(board('empty'));
    await db.run(board('full'));
    await db.run(sql`insert into element values ('full', 'a', 1, 1, 1, 0, 1, '', '{"نص":1}'), ('full', 'b', 1, 1, 1, 1, 1, '', '{}')`);
    await db.run(sql`insert into file values ('full', 'f', 'image/png', 1, x'0000000000')`);
    await db.run(sql`insert into thumb values ('full', 'image/webp', x'000000')`);
    await db.run(sql`insert into version values ('v', 'full', null, 1, 1, 1, '[]', x'00000000000000')`);
    await runMigrations();
    await runMigrations();
    expect(await db.select().from(drawing).orderBy(drawing.id)).toMatchObject([
      { id: 'empty', bytes: 0, count: 1, updatedAt: 2 },
      { id: 'full', bytes: 10 + 2 + 5 + 3 + 7, title: 'لوحة', count: 1, updatedAt: 2, snapshotAt: 3 },
    ]);
    await closeDb();
    process.env.FREEDRAW_DB = url;
  });
});
