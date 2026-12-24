import { and, eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { El } from '@/engine/types';
import { getDb } from '@/server/db';
import { KEEP, MAX_ELEMENTS } from '@/server/limits';
import { drawing, element, presence } from '@/server/schema';
import { PUSHES } from '@/server/throttle';
import type { Presence, SyncResponse, VersionContent, VersionMeta } from '@/sync/types';
import { countRoundTrips, EVERY_TYPE, freshDatabase, SETTINGS, shape, signUp, Visitor } from './server-kit';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

let cleanUp: () => Promise<void>;
let owner: Visitor;
let id: string;
beforeAll(async () => {
  cleanUp = await freshDatabase();
  owner = await signUp('منى');
});
afterAll(() => cleanUp());
beforeEach(async () => {
  id = await owner.board();
});
afterEach(() => {
  vi.useRealTimers();
});

const at = (ms: number) => vi.useFakeTimers({ toFake: ['Date'], now: ms });
const count = async () => {
  const db = await getDb();
  return (await db.select({ count: drawing.count }).from(drawing).where(eq(drawing.id, id)))[0].count;
};

describe('pushing and pulling', () => {
  it('stores every element type exactly as it was sent', async () => {
    const pushed = await owner.sync(id, { elements: EVERY_TYPE });
    expect(pushed.data.rejected).toBeUndefined();
    expect(pushed.data).toMatchObject({ rev: 1, role: 'owner', title: 'لوحة', settings: SETTINGS, peers: [] });
    const { data } = await owner.sync(id, { client: 'tab-b' });
    const byId = (els: El[]) => Object.fromEntries(els.map((el) => [el.id, el]));
    expect(byId(data.elements)).toEqual(byId(EVERY_TYPE));
    expect(await count()).toBe(EVERY_TYPE.length);
  });

  it('sends only what changed after the cursor', async () => {
    await owner.sync(id, { elements: [shape('a'), shape('b')] });
    await owner.sync(id, { since: 1, elements: [shape('b', { version: 2, x: 5 })] });
    const { data } = await owner.sync(id, { client: 'tab-b', since: 1 });
    expect(data.elements).toEqual([shape('b', { version: 2, x: 5 })]);
    expect((await owner.sync(id, { client: 'tab-b', since: 2 })).data).toMatchObject({ rev: 2, elements: [] });
  });

  it('stores an element only on top of the copy it was made from', async () => {
    const [first, second] = [shape('a'), shape('a', { version: 2, nonce: 5, x: 1 })];
    await owner.sync(id, { elements: [first] });
    const base = { version: first.version, nonce: first.nonce };
    const made = await owner.sync(id, { client: 'tab-b', since: 1, pushes: [{ el: second, base }] });
    expect(made.data).toMatchObject({ rev: 2, accepted: { elements: ['a'] } });
    expect(made.data.conflicts).toBeUndefined();

    // A higher version alone wins nothing.
    const late = shape('a', { version: 90, nonce: 1, x: 7 });
    for (const from of [base, null, { version: 2, nonce: 6 }]) {
      const { data } = await owner.sync(id, { client: 'tab-c', since: 2, pushes: [{ el: late, base: from }] });
      expect(data).toMatchObject({ rev: 2, accepted: { elements: [] }, conflicts: [second], elements: [] });
    }
    const merged = await owner.sync(id, { client: 'tab-c', since: 2, pushes: [{ el: late, base: { version: 2, nonce: 5 } }] });
    expect(merged.data).toMatchObject({ rev: 3, accepted: { elements: ['a'] } });
  });

  it('stores one of the pushes that arrive at the same moment and tells the others', async () => {
    const pushes = Array.from({ length: 12 }, (_, i) =>
      owner.sync(id, {
        client: `tab-${i}`, push: 'p1',
        pushes: [{ el: shape('same', { nonce: i, x: i }), base: null }, { el: shape(`own${i}`), base: null }],
      }),
    );
    const answers = await Promise.all(pushes);
    expect(answers.map((a) => a.status)).toEqual(Array(12).fill(200));
    const { data } = await owner.sync(id, {});
    const stored = data.elements.find((el) => el.id === 'same')!;
    const winners = answers.filter((a) => a.data.accepted!.elements.includes('same'));
    expect(winners).toHaveLength(1);
    expect(winners[0].data.conflicts).toBeUndefined();
    for (const [i, a] of answers.entries()) {
      expect(a.data.accepted!.elements).toContain(`own${i}`);
      if (a !== winners[0]) expect(a.data.conflicts).toEqual([stored]);
    }
    expect(await count()).toBe(13);
  });

  it('takes an element whose row is long gone', async () => {
    const { data } = await owner.sync(id, { pushes: [{ el: shape('a', { version: 9 }), base: { version: 8, nonce: 1 } }] });
    expect(data.accepted).toEqual({ elements: ['a'] });
  });

  it('answers a repeated push like the first time, also when somebody built on it', async () => {
    const push = { push: 'p1', pushes: [{ el: shape('a', { x: 5 }), base: null }], title: 'اسم', was: { title: 'لوحة' } };
    expect((await owner.sync(id, push)).data).toMatchObject({ rev: 1, accepted: { elements: ['a'], title: true } });
    expect((await owner.sync(id, push)).data).toMatchObject({ rev: 1, accepted: { elements: ['a'], title: true } });

    const next = shape('a', { version: 2, nonce: 3, x: 5, y: 1 });
    await owner.sync(id, { client: 'tab-b', since: 1, push: 'q1', pushes: [{ el: next, base: { version: 1, nonce: 100 } }], title: 'اسم آخر' });
    const again = (await owner.sync(id, push)).data;
    expect(again).toMatchObject({ rev: 2, title: 'اسم آخر', accepted: { elements: ['a'], title: true }, elements: [next] });
    expect(again.conflicts).toBeUndefined();
    // Under another name it is an ordinary conflict.
    expect((await owner.sync(id, { ...push, push: 'p2' })).data).toMatchObject({ accepted: { elements: [] }, conflicts: [next] });
  });

  it('changes the title and the settings only on top of the ones they were made from', async () => {
    const grid = { ...SETTINGS, paper: 'grid' as const };
    await owner.sync(id, { title: 'أول', settings: grid });
    const late = await owner.sync(id, { title: 'ثانٍ', settings: { ...SETTINGS, paper: 'lines' }, was: { title: 'لوحة', settings: SETTINGS } });
    expect(late.data).toMatchObject({ rev: 1, title: 'أول', settings: grid, accepted: { elements: [] } });
    expect(late.data.accepted).not.toHaveProperty('title');
    const good = await owner.sync(id, { title: 'ثانٍ', settings: SETTINGS, was: { title: 'أول', settings: { statusNames: {}, paper: 'grid', baseLang: 'ar' } } });
    expect(good.data).toMatchObject({ rev: 2, title: 'ثانٍ', settings: SETTINGS, accepted: { title: true, settings: true } });
  });

  it('keeps deletions as tombstones and counts what is left', async () => {
    await owner.sync(id, { elements: [shape('a'), shape('b')] });
    await owner.sync(id, { since: 1, elements: [shape('a', { version: 2, deleted: true })] });
    const { data } = await owner.sync(id, { client: 'tab-b', since: 1 });
    expect(data.elements).toMatchObject([{ id: 'a', deleted: true }]);
    expect(await count()).toBe(1);
  });

  it('syncs the title and the settings', async () => {
    const settings = { ...SETTINGS, paper: 'grid' as const, statusNames: { done: { ar: 'انتهى', en: 'Closed' } } };
    const { data } = await owner.sync(id, { title: 'عنوان جديد', settings });
    expect(data).toMatchObject({ rev: 1, title: 'عنوان جديد', settings });
    expect((await owner.sync(id, { client: 'tab-b' })).data).toMatchObject({ title: 'عنوان جديد', settings });
  });
});

describe('what is refused', () => {
  it('skips broken elements and stores the others', async () => {
    const { status, data } = await owner.sync(id, {
      elements: [
        shape('good'),
        shape('script', { link: 'javascript:alert(1)' }),
        shape('colour', { fill: 'url(#x)' }),
        shape('far', { x: 1e300 }),
      ],
    });
    expect(status).toBe(200);
    expect(data.rejected).toEqual([
      { id: 'script', code: 'invalid' }, { id: 'colour', code: 'invalid' }, { id: 'far', code: 'invalid' },
    ]);
    expect(data.accepted).toEqual({ elements: ['good'] });
    expect(data.elements.map((el) => el.id)).toEqual(['good']);
  });

  it('names a broken element even when little of it is left, and passes over nameless ones', async () => {
    const junk = [{ el: { id: '../x' }, base: null }, { el: null }, 7, { el: shape('a'), base: 'x' }, { el: shape('b'), base: null }];
    const { status, data } = await owner.call<SyncResponse>('POST', `/api/drawings/${id}/sync`, { client: 'c', since: 0, elements: junk });
    expect(status).toBe(200);
    expect(data.rejected).toEqual([{ id: '../x', code: 'invalid' }, { id: 'a', code: 'invalid' }]);
    expect(data.accepted).toEqual({ elements: ['b'] });
  });

  it('lowers a version that ran far ahead instead of refusing it', async () => {
    const { data } = await owner.sync(id, { push: 'p1', elements: [shape('a', { version: 5_000_000 }), shape('b', { version: 900_000 })] });
    expect(data.accepted).toEqual({ elements: ['a', 'b'] });
    expect(data.elements).toEqual([shape('a', { version: 1_000_000 }), shape('b', { version: 900_000 })]);
  });

  it('refuses requests it cannot read, and bodies over 4 MB', async () => {
    for (const body of [{}, { client: 'c' }, { client: 'c', since: -1 }, { client: 'c', since: 0, elements: {} }]) {
      expect((await owner.call('POST', `/api/drawings/${id}/sync`, body)).status).toBe(400);
    }
    const huge = await owner.call('POST', `/api/drawings/${id}/sync`, { client: 'c', since: 0, junk: 'x'.repeat(4 * 1024 * 1024) });
    expect([huge.status, huge.data]).toEqual([413, { error: 'too_large' }]);
  });

  it('slows down whoever pushes without end, and nobody else', async () => {
    const me = await signUp('مستعجل');
    const mine = await me.board();
    const push = (i: number) => me.sync(mine, { since: i, elements: [shape('a', { version: i + 1, x: i })] });
    const first = Array.from({ length: PUSHES.max({ userId: 'x', token: null }) }, (_, i) => i);
    const start = Date.now();
    at(start);
    for (const i of first) expect((await push(i)).status).toBe(200);
    const busy = await push(first.length);
    expect([busy.status, busy.data]).toEqual([429, { error: 'busy' }]);
    expect((await me.sync(mine, { since: 1 })).status).toBe(200);
    expect((await owner.sync(id, { elements: [shape('a')] })).status).toBe(200);
    at(start + MINUTE + 1);
    expect((await push(first.length)).status).toBe(200);
    // Hundreds of real pushes: slow on a busy computer.
  }, 30_000);

  it('takes a board up to its limit and not one element further', async () => {
    const many = Array.from({ length: MAX_ELEMENTS }, (_, i) => shape(`e${i}`));
    expect((await owner.sync(id, { elements: many.slice(0, 3_000) })).status).toBe(200);
    expect((await owner.sync(id, { since: 1, elements: many.slice(3_000) })).status).toBe(200);
    expect(await count()).toBe(MAX_ELEMENTS);
    const over = await owner.sync(id, { since: 2, elements: [shape('extra'), shape('e0', { version: 2 })] });
    expect(over.data).toMatchObject({ rev: 3, rejected: [{ id: 'extra', code: 'limit' }], accepted: { elements: ['e0'] } });
    expect(await count()).toBe(MAX_ELEMENTS);
    const swap = [shape('extra'), shape('e0', { version: 3, deleted: true })];
    expect((await owner.sync(id, { since: 3, elements: swap })).data.accepted?.elements).toEqual(['extra', 'e0']);
    expect(await count()).toBe(MAX_ELEMENTS);
  });
});

it('refuses an element that would fill an answer by itself, but not the board around it', async () => {
  const cell = { ar: 'نصّ '.repeat(4_000), en: '' };
  const table = { ...EVERY_TYPE.find((el) => el.type === 'table')!, id: 'big', cols: [50], rows: new Array<number>(120).fill(20), cells: Array.from({ length: 120 }, () => [cell]) };
  const { status, data } = await owner.sync(id, { elements: [table as El, shape('small')] });
  expect(status).toBe(200);
  expect(data).toMatchObject({ rejected: [{ id: 'big', code: 'limit' }], accepted: { elements: ['small'] } });
});

describe('long answers', () => {
  const big = (i: number) => shape(`e${String(i).padStart(3, '0')}`, { title: { ar: 'نصّ '.repeat(2_500), en: '' } });

  it('come in pieces, also when one push holds more than fits', async () => {
    const many = Array.from({ length: 300 }, (_, i) => big(i));
    await owner.sync(id, { elements: many.slice(0, 160) });
    await owner.sync(id, { since: 1, elements: many.slice(160) });
    const seen: string[] = [];
    let cursor: { since: number; after?: string } = { since: 0 };
    let answers = 0;
    for (;;) {
      const res = await owner.raw('POST', `/api/drawings/${id}/sync`, { client: 'tab-b', ...cursor });
      const body = await res.text();
      expect(new TextEncoder().encode(body).length).toBeLessThan(3_100_000);
      const data = JSON.parse(body) as SyncResponse;
      seen.push(...data.elements.map((el) => el.id));
      answers++;
      if (!data.more) {
        expect(data.rev).toBe(2);
        break;
      }
      cursor = { since: data.rev, after: data.after };
    }
    expect(answers).toBeGreaterThan(1);
    expect(seen).toEqual(many.map((el) => el.id));
  });
});

describe('presence', () => {
  const me = (name: string): Presence => ({ name, color: '#e03131', cursor: { x: 1, y: 2 }, selection: ['a'] });

  it('shows who else is here for 20 seconds', async () => {
    const start = Date.now();
    at(start);
    const guest = new Visitor(await owner.share(id, 'edit'));
    await owner.sync(id, { client: 'tab-a', presence: me('منى') });
    const { data } = await guest.sync(id, { client: 'tab-b', presence: me('ضيف') });
    expect(data.peers).toEqual([{ id: 'tab-a', ...me('منى'), seen: start }]);
    at(start + 15_000);
    expect((await owner.sync(id, { client: 'tab-a' })).data.peers).toMatchObject([{ id: 'tab-b', name: 'ضيف' }]);
    at(start + 21_000);
    expect((await owner.sync(id, { client: 'tab-a', presence: me('منى') })).data.peers).toEqual([]);
    const db = await getDb();
    expect(await db.select().from(presence).where(eq(presence.drawingId, id))).toHaveLength(1);
  });

  it('neither shows viewers nor tells them who is here', async () => {
    const guest = new Visitor(await owner.share(id, 'view'));
    await owner.sync(id, { client: 'tab-a', presence: me('منى') });
    expect((await guest.sync(id, { client: 'tab-b', presence: me('زائر') })).data.peers).toEqual([]);
    expect((await guest.sync(id, { client: 'tab-b' })).data.peers).toEqual([]);
    expect((await owner.sync(id, { client: 'tab-a' })).data.peers).toEqual([]);
  });
});

describe('what was deleted', () => {
  const SECRET = 'سر 99999';
  const secrets = EVERY_TYPE.map((el) => ({ ...el, link: 'https://example.com/99999' }) as El);
  const secret = shape('secret', { title: { ar: SECRET, en: SECRET } });
  const gone = (els: El[]) => els.map((el) => ({ ...el, version: el.version + 1, deleted: true }) as El);

  it('reaches the viewers of a link as a bare id', async () => {
    await owner.sync(id, { elements: [...secrets, secret, shape('stays')] });
    const viewer = new Visitor(await owner.share(id, 'view'));
    expect(JSON.stringify((await viewer.sync(id, {})).data)).toContain(SECRET);
    await owner.sync(id, { since: 1, elements: gone([...secrets, secret]) });

    // Somebody who has the board open, and somebody who opens it now.
    for (const since of [1, 0]) {
      const { data } = await viewer.sync(id, { client: `tab-${since}`, since });
      expect(data.elements.filter((el) => el.deleted)).toHaveLength(secrets.length + 1);
      expect(data.elements.filter((el) => !el.deleted).map((el) => el.id)).toEqual(since ? [] : ['stays']);
      for (const el of data.elements) {
        if (el.deleted) expect(Object.keys(el).sort()).toEqual(['deleted', 'id', 'nonce', 'type', 'updated', 'version', 'z']);
      }
      expect(JSON.stringify(data)).not.toContain('99999');
    }
  });

  it('stays whole for people who can edit, because undo and merging need it', async () => {
    await owner.sync(id, { elements: [secret] });
    const editor = new Visitor(await owner.share(id, 'edit'));
    await owner.sync(id, { since: 1, elements: gone([secret]) });
    expect((await editor.sync(id, {})).data.elements).toEqual(gone([secret]));
  });
});

describe('forgetting old deletions', () => {
  it('sends the whole board to a client that slept through them', async () => {
    const start = Date.now();
    at(start);
    await owner.sync(id, { elements: [shape('a'), shape('b'), shape('c')] });
    await owner.sync(id, { since: 1, elements: [shape('a', { version: 2, deleted: true })] });
    at(start + 31 * DAY);
    await owner.sync(id, { since: 2, elements: [shape('b', { version: 2 })] });
    const db = await getDb();
    expect(await db.select().from(element).where(and(eq(element.drawingId, id), eq(element.deleted, true)))).toHaveLength(0);

    const late = await owner.sync(id, { client: 'tab-late', since: 1 });
    expect(late.data).toMatchObject({ rev: 3, reset: true });
    expect(late.data.elements.map((el) => el.id).sort()).toEqual(['b', 'c']);
    const pushing = await owner.sync(id, { client: 'tab-late', since: 1, elements: [shape('d')] });
    expect(pushing.data.reset).toBe(true);
    expect(pushing.data.elements.map((el) => el.id).sort()).toEqual(['b', 'c', 'd']);
    const current = await owner.sync(id, { since: 2 });
    expect(current.data.reset).toBeUndefined();
    expect((await owner.sync(id, { since: 0 })).data.reset).toBeUndefined();
  });

  it('starts over when the cursor is ahead of the board', async () => {
    await owner.sync(id, { elements: [shape('a')] });
    expect((await owner.sync(id, { since: 40 })).data).toMatchObject({ rev: 1, reset: true, elements: [{ id: 'a' }] });
    const push = await owner.sync(id, { since: 2, elements: [shape('b')] });
    expect(push.data).toMatchObject({ rev: 2, reset: true });
    expect(push.data.elements).toHaveLength(2);
  });
});

describe('history', () => {
  const versions = async (who = owner) =>
    (await who.call<{ items: VersionMeta[] }>('GET', `/api/drawings/${id}/versions`)).data.items;
  const open = async (version: string) =>
    (await owner.call<VersionContent>('GET', `/api/drawings/${id}/versions/${version}`)).data;

  it('keeps the board from before a push, at most every ten minutes', async () => {
    const start = Date.now() + MINUTE;
    at(start);
    await owner.sync(id, { title: 'الأولى', elements: [shape('a'), shape('gone')] });
    await owner.sync(id, { since: 1, elements: [shape('gone', { version: 2, deleted: true })] });
    expect(await versions()).toEqual([]);
    at(start + 11 * MINUTE);
    await owner.sync(id, { since: 2, elements: [shape('a', { version: 2, x: 99 })] });
    await owner.sync(id, { since: 3, elements: [shape('a', { version: 3, x: 100 })] });
    const [only, ...none] = await versions();
    expect(none).toEqual([]);
    expect(only).toEqual({ id: only.id, name: null, rev: 2, count: 1, createdAt: start });
    expect(await open(only.id)).toEqual({ elements: [shape('a')], settings: SETTINGS, title: 'الأولى' });
  });

  it('keeps the newest automatic versions and every named one', async () => {
    const start = Date.now() + MINUTE;
    at(start);
    await owner.sync(id, { elements: [shape('a')] });
    const named = await owner.call<{ item: VersionMeta }>('POST', `/api/drawings/${id}/versions`, { name: ' قبل الاجتماع ' });
    expect(named.data.item).toMatchObject({ name: 'قبل الاجتماع', rev: 1, count: 1 });
    for (let i = 1; i <= KEEP.versions + 3; i++) {
      at(start + i * 11 * MINUTE);
      await owner.sync(id, { since: i, elements: [shape('a', { version: i + 1, x: i })] });
    }
    const items = await versions();
    expect(items.filter((v) => v.name === null)).toHaveLength(KEEP.versions);
    expect(items.filter((v) => v.name !== null)).toHaveLength(1);
    expect(items[0].rev).toBe(KEEP.versions + 3);
    expect((await open(named.data.item.id)).elements).toEqual([shape('a')]);
  });

  it('does not keep an empty board', async () => {
    at(Date.now() + 11 * MINUTE);
    await owner.sync(id, { elements: [shape('a')] });
    expect(await versions()).toEqual([]);
  });

  it('makes one snapshot when two pushes are due together', async () => {
    const start = Date.now() + MINUTE;
    at(start);
    await owner.sync(id, { elements: [shape('a')] });
    at(start + 11 * MINUTE);
    await Promise.all(['b', 'c', 'd'].map((el) => owner.sync(id, { client: `tab-${el}`, since: 1, elements: [shape(el)] })));
    expect(await versions()).toHaveLength(1);
  });

  it('opens a version through its own board only', async () => {
    const named = await owner.call<{ item: VersionMeta }>('POST', `/api/drawings/${id}/versions`, { name: 'x' });
    const other = await owner.board();
    expect((await owner.call('GET', `/api/drawings/${other}/versions/${named.data.item.id}`)).status).toBe(404);
    expect((await owner.call('POST', `/api/drawings/${id}/versions`, { name: '  ' })).status).toBe(400);
  });
});

describe('cost', () => {
  it('needs two round trips for a push and one for a poll, snapshot included', async () => {
    const many = Array.from({ length: 500 }, (_, i) => shape(`e${i}`, { title: { ar: `عنصر رقم ${i}`, en: '' } }));
    // Other tests moved the clock, and with it the age of the session cookie.
    const me = await signUp('سعاد');
    id = await me.board();
    const start = Date.now();
    at(start);
    expect(await countRoundTrips(() => me.sync(id, { elements: many }))).toBe(2);
    at(start + 11 * MINUTE);
    const next = many.map((el) => ({ ...el, version: 2 }));
    // The cookie cache has run out by now: two of these four look up the session and its user.
    expect(await countRoundTrips(() => me.sync(id, { since: 1, elements: next }))).toBe(4);
    expect(await countRoundTrips(() => me.sync(id, { since: 2 }))).toBe(1);
    const who: Presence = { name: 'منى', color: '#e03131', cursor: null, selection: [] };
    expect(await countRoundTrips(() => me.sync(id, { since: 2, presence: who }))).toBe(2);
  });
});
