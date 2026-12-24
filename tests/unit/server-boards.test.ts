import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '@/server/db';
import { MAX_BOARDS } from '@/server/limits';
import { drawing, user } from '@/server/schema';
import type { DrawingMeta, Role, ShareInfo } from '@/sync/types';
import { freshDatabase, SETTINGS, shape, signUp, uniqueId, Visitor } from './server-kit';

type One = { item: DrawingMeta; role: Role; error: string };
type Many = { items: DrawingMeta[] };

let cleanUp: () => Promise<void>;
let owner: Visitor;
let stranger: Visitor;
beforeAll(async () => {
  cleanUp = await freshDatabase();
  owner = await signUp('منى');
  stranger = await signUp('غريب');
});
afterAll(() => cleanUp());

const titles = (answer: { data: Many }) => answer.data.items.map((item) => item.title);

describe('creating', () => {
  it('makes a board once, however often the request is repeated', async () => {
    const id = uniqueId();
    const body = { id, title: 'خريطة العمل ', settings: SETTINGS };
    const first = await owner.call<One>('POST', '/api/drawings', body);
    expect(first.data.item).toMatchObject({
      id, title: 'خريطة العمل ', rev: 0, count: 0, starred: false, shareMode: 'off', shareToken: null, thumbRev: 0, trashedAt: null,
    });
    const second = await owner.call<One>('POST', '/api/drawings', { ...body, title: 'آخر' });
    expect(second.data).toEqual(first.data);
    const theirs = await stranger.call<One>('POST', '/api/drawings', body);
    expect([theirs.status, theirs.data]).toEqual([409, { error: 'conflict' }]);
  });

  it('refuses bad input', async () => {
    for (const body of [{}, { id: 'a b', title: '', settings: SETTINGS }, { id: 'ok', title: '', settings: { baseLang: 'fr' } }]) {
      expect((await owner.call('POST', '/api/drawings', body)).status).toBe(400);
    }
    const broken = await owner.raw('POST', '/api/drawings', new TextEncoder().encode('{'));
    expect(broken.status).toBe(400);
  });

  it('stops at the limit of boards per account', async () => {
    const full = await signUp('كثير');
    const first = await full.board();
    const db = await getDb();
    await db.run(sql`
      insert into ${drawing} (id, owner_id, title, title_key, settings, created_at, updated_at, snapshot_at)
      with recursive n(i) as (select 1 union all select i + 1 from n where i < ${MAX_BOARDS - 1})
      select 'full' || i, (select owner_id from ${drawing} where id = ${first}), '', '', '{}', 1, 1, 1 from n`);
    const id = uniqueId();
    const over = await full.call<One>('POST', '/api/drawings', { id, title: '', settings: SETTINGS });
    expect([over.status, over.data]).toEqual([413, { error: 'limit' }]);
    // Repeating an earlier request still answers with the board.
    expect((await full.call('POST', '/api/drawings', { id: first, title: '', settings: SETTINGS })).status).toBe(200);
  });
});

describe('who may open a board', () => {
  it('answers 404 to others, whether the board exists or not, and 401 to nobody', async () => {
    const id = await owner.board();
    const requests: [string, string, unknown?][] = [
      ['GET', ''], ['PATCH', '', { title: 'x' }], ['DELETE', ''], ['POST', '/sync', { client: 'c', since: 0 }],
      ['POST', '/share', { mode: 'edit' }], ['GET', '/versions'], ['POST', '/versions', { name: 'x' }],
      ['GET', '/versions/v1'], ['GET', '/thumb'], ['GET', '/files/f1'], ['PUT', '/files/f1', new Uint8Array([1])],
      ['PUT', '/thumb', new Uint8Array([1])],
    ];
    for (const [method, path, body] of requests) {
      for (const target of [id, 'no-such-board']) {
        const theirs = await stranger.call(method, `/api/drawings/${target}${path}`, body);
        expect([method, path, theirs.status, theirs.data]).toEqual([method, path, 404, { error: 'not_found' }]);
        const nobody = await new Visitor().call(method, `/api/drawings/${target}${path}`, body);
        expect([method, path, nobody.status]).toEqual([method, path, 401]);
        const guess = await new Visitor('A'.repeat(24)).call(method, `/api/drawings/${target}${path}`, body);
        expect([method, path, guess.status]).toEqual([method, path, 404]);
      }
    }
    expect((await owner.call('GET', `/api/drawings/${id}`)).status).toBe(200);
  });

  it('refuses writes that another site started', async () => {
    const id = await owner.board();
    const path = `/api/drawings/${id}`;
    const send = async (headers: Record<string, string>) => (await owner.call('PATCH', path, { title: 'x' }, headers)).status;
    expect(await send({ 'sec-fetch-site': 'cross-site' })).toBe(403);
    expect(await send({ 'sec-fetch-site': 'same-site' })).toBe(403);
    expect(await send({ origin: 'https://evil.example' })).toBe(403);
    expect(await send({ origin: 'null' })).toBe(403);
    expect(await send({ 'sec-fetch-site': 'same-origin' })).toBe(200);
  });
});

describe('my boards', () => {
  it('lists, stars, searches, trashes and deletes', async () => {
    const me = await signUp('سلمى');
    const plan = await me.board('خطة الإطلاق');
    const other = await me.board('Shopping list');
    await me.sync(plan, { elements: [shape('a', { title: { ar: 'مُراجَعة الأسعار ١٢', en: '' }, body: { ar: '', en: 'Budget 50%' } })] });
    const list = (query: string) => me.call<Many>('GET', `/api/drawings?${query}`);

    expect(titles(await list(''))).toEqual(['خطة الإطلاق', 'Shopping list']);
    expect((await list('')).data.items[0]).toMatchObject({ rev: 1, count: 1 });
    // Different spelling, vowel marks, digits and case all find the same words.
    for (const q of ['خطه الاطلاق', 'مراجعه الاسعار 12', 'budget 50%', 'الاسعار خطة']) {
      expect(titles(await list(`q=${encodeURIComponent(q)}`))).toEqual(['خطة الإطلاق']);
    }
    expect(titles(await list('q=%25'))).toEqual(['خطة الإطلاق']);
    expect(titles(await list('q=nothing'))).toEqual([]);

    await me.call('PATCH', `/api/drawings/${other}`, { starred: true });
    expect(titles(await list('view=starred'))).toEqual(['Shopping list']);

    expect((await me.call<One>('DELETE', `/api/drawings/${other}`)).data).toEqual({ error: 'not_trashed' });
    const trashed = await me.call<One>('PATCH', `/api/drawings/${other}`, { trashed: true });
    expect(trashed.data.item.trashedAt).toBeGreaterThan(0);
    expect(titles(await list(''))).toEqual(['خطة الإطلاق']);
    expect(titles(await list('view=starred'))).toEqual([]);
    expect(titles(await list('view=trash'))).toEqual(['Shopping list']);
    await me.call('PATCH', `/api/drawings/${other}`, { trashed: false });
    expect(titles(await list('view=trash'))).toEqual([]);

    await me.call('PATCH', `/api/drawings/${other}`, { trashed: true });
    expect((await me.call('DELETE', `/api/drawings/${other}`)).data).toEqual({ ok: true });
    expect((await me.call('GET', `/api/drawings/${other}`)).status).toBe(404);
    expect(titles(await list('view=trash'))).toEqual([]);
  });

  it('takes a board out of the trash when its owner goes on drawing on it', async () => {
    const me = await signUp('هند');
    const id = await me.board('عدتُ إليها');
    await me.sync(id, { elements: [shape('a'), shape('b')] });
    const trashedAt = async () => (await me.call<One>('GET', `/api/drawings/${id}`)).data.item.trashedAt;
    await me.call('PATCH', `/api/drawings/${id}`, { trashed: true });
    // Cleaning up on another device is no reason to bring it back, and neither is a name.
    await me.sync(id, { since: 1, elements: [shape('b', { version: 2, deleted: true })] });
    await me.sync(id, { since: 2, title: 'اسم' });
    expect(await trashedAt()).toBeGreaterThan(0);
    expect((await me.sync(id, { since: 3, elements: [shape('a', { version: 2, x: 5 })] })).status).toBe(200);
    expect(await trashedAt()).toBeNull();
    expect(titles(await me.call<Many>('GET', '/api/drawings'))).toEqual(['اسم']);
  });

  it('forgets the words of deleted elements', async () => {
    const me = await signUp('نور');
    const id = await me.board('لوحة');
    await me.sync(id, { elements: [shape('a', { title: { ar: 'زيتون', en: '' } }), shape('b')] });
    const find = async () => (await me.call<Many>('GET', `/api/drawings?q=${encodeURIComponent('زيتون')}`)).data.items.length;
    expect(await find()).toBe(1);
    await me.sync(id, { since: 1, elements: [shape('a', { version: 2, deleted: true })] });
    expect(await find()).toBe(0);
  });
});

describe('sharing', () => {
  it('opens a board by link, with the role the owner chose', async () => {
    const id = await owner.board('مشتركة');
    await owner.sync(id, { elements: [shape('a')] });
    const token = await owner.share(id, 'view');
    expect(token).toMatch(/^[A-Za-z0-9_-]{22,}$/);
    const info = await new Visitor().call<ShareInfo>('GET', `/api/share/${token}`);
    expect(info.data).toEqual({ id, title: 'مشتركة', role: 'view', ownerName: 'منى' });

    const guest = new Visitor(token);
    const opened = await guest.call<One>('GET', `/api/drawings/${id}`);
    expect(opened.data).toMatchObject({ role: 'view', item: { shareToken: null, starred: false } });
    const seen = await guest.sync(id, {});
    expect(seen.data).toMatchObject({ role: 'view', rev: 1, peers: [] });
    expect(seen.data.elements).toEqual([shape('a')]);

    const push = { elements: [shape('b')] };
    expect((await guest.sync(id, push)).data).toEqual({ error: 'read_only' });
    expect((await guest.sync(id, { title: 'x' })).status).toBe(403);
    for (const [method, path, body] of [
      ['PATCH', '', { title: 'x' }], ['GET', '/versions', undefined], ['POST', '/versions', { name: 'x' }],
      ['PUT', '/thumb', new Uint8Array([1])], ['POST', '/share', { mode: 'edit' }],
    ] as const) {
      expect((await guest.call(method, `/api/drawings/${id}${path}`, body)).status).toBe(403);
    }

    expect(await owner.share(id, 'edit')).toBe(token);
    expect((await guest.sync(id, push)).data).toMatchObject({ role: 'edit', rev: 2 });
    expect((await guest.call('PATCH', `/api/drawings/${id}`, { title: 'جديد' })).status).toBe(200);
    // Even an editor cannot take over what belongs to the owner.
    for (const body of [{ trashed: true }, { starred: true }]) {
      expect((await guest.call('PATCH', `/api/drawings/${id}`, body)).status).toBe(403);
    }
    expect((await guest.call('POST', `/api/drawings/${id}/share`, { mode: 'off' })).status).toBe(403);
    expect((await guest.call('DELETE', `/api/drawings/${id}`)).status).toBe(403);
  });

  it('closes old links for good', async () => {
    const id = await owner.board();
    const works = async (token: string) => [
      (await new Visitor(token).sync(id, {})).status,
      (await new Visitor().call('GET', `/api/share/${token}`)).status,
      (await new Visitor().raw('GET', `/api/share/${token}/image`)).status,
    ];
    const first = await owner.share(id, 'edit');
    expect(await works(first)).toEqual([200, 200, 200]);
    const second = await owner.share(id, 'edit', true);
    expect(await works(first)).toEqual([404, 404, 404]);
    expect(await works(second)).toEqual([200, 200, 200]);
    await owner.share(id, 'off');
    expect(await works(second)).toEqual([404, 404, 404]);
    const third = await owner.share(id, 'view');
    expect(await works(second)).toEqual([404, 404, 404]);
    expect(await works(third)).toEqual([200, 200, 200]);
    // A token opens its own board only.
    const elsewhere = await owner.board();
    expect((await new Visitor(third).sync(elsewhere, {})).status).toBe(404);
    // The trash closes the link, and restoring opens it again.
    await owner.call('PATCH', `/api/drawings/${id}`, { trashed: true });
    expect(await works(third)).toEqual([404, 404, 404]);
    expect((await owner.sync(id, {})).status).toBe(200);
    await owner.call('PATCH', `/api/drawings/${id}`, { trashed: false });
    expect(await works(third)).toEqual([200, 200, 200]);
  });

  it('hides an address the owner typed as a name', async () => {
    const id = await owner.board();
    const token = await owner.share(id, 'view');
    const db = await getDb();
    await db.update(user).set({ name: 'muna.ali@example.com' }).where(sql`id = (select owner_id from drawing where id = ${id})`);
    const res = await new Visitor().raw('GET', `/api/share/${token}`);
    const text = await res.text();
    expect(text).not.toContain('@');
    expect(JSON.parse(text).ownerName).toBe('muna ali');
  });
});
