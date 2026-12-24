import { sql } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb } from '@/server/db';
import { MAX_NAMED_VERSIONS } from '@/server/limits';
import { version } from '@/server/schema';
import type { VersionContent, VersionMeta } from '@/sync/types';
import { freshDatabase, SETTINGS, shape, signUp, Visitor } from './server-kit';

const MINUTE = 60_000;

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
  await owner.sync(id, { elements: [shape('a')] });
});
afterEach(() => {
  vi.useRealTimers();
});

type One = { item: VersionMeta; error: string };
const save = (name: string, who = owner) => who.call<One>('POST', `/api/drawings/${id}/versions`, { name });
const remove = async (vid: string, who = owner, board = id) => {
  const { status, data } = await who.call('DELETE', `/api/drawings/${board}/versions/${vid}`);
  return [status, data];
};
const versions = async () => (await owner.call<{ items: VersionMeta[] }>('GET', `/api/drawings/${id}/versions`)).data.items;
const fillSlots = async (n: number) => {
  const db = await getDb();
  await db.run(sql`
    insert into ${version} (id, drawing_id, name, rev, count, created_at, files, data)
    with recursive n(i) as (select 1 union all select i + 1 from n where i < ${n})
    select ${id} || i, ${id}, 'v' || i, 1, 1, i, '[]', x'00' from n`);
};

describe('deleting a named version', () => {
  it('is up to the owner, and makes room for another one', async () => {
    await fillSlots(MAX_NAMED_VERSIONS - 1);
    const { data } = await save('الأخيرة');
    const full = await save('زائدة');
    expect([full.status, full.data]).toEqual([413, { error: 'limit' }]);

    const editor = new Visitor(await owner.share(id, 'edit'));
    expect(await remove(data.item.id, editor)).toEqual([403, { error: 'read_only' }]);
    expect(await remove(data.item.id, await signUp('غريب'))).toEqual([404, { error: 'not_found' }]);
    expect(await remove(data.item.id, owner, await owner.board())).toEqual([404, { error: 'not_found' }]);
    expect(await versions()).toHaveLength(MAX_NAMED_VERSIONS);

    expect(await remove(data.item.id)).toEqual([200, { ok: true }]);
    expect(await remove(data.item.id)).toEqual([404, { error: 'not_found' }]);
    expect(await versions()).toHaveLength(MAX_NAMED_VERSIONS - 1);
    expect((await save('زائدة')).status).toBe(200);
  });

  it('leaves the automatic ones alone', async () => {
    const start = Date.now();
    vi.useFakeTimers({ toFake: ['Date'], now: start + 11 * MINUTE });
    await owner.sync(id, { since: 1, elements: [shape('a', { version: 2 })] });
    const [automatic] = await versions();
    expect(automatic.name).toBeNull();
    expect(await remove(automatic.id)).toEqual([404, { error: 'not_found' }]);
    expect(await versions()).toHaveLength(1);
  });

  it('does not work for a device that was signed out', async () => {
    const { data } = await save('x');
    const lost = new Visitor();
    for (const [name, value] of owner.cookies) lost.cookies.set(name, value);
    await owner.call('POST', '/api/auth/sign-out', {});
    expect(await remove(data.item.id, lost)).toEqual([401, { error: 'unauthorized' }]);
  });
});

describe('saving a named version', () => {
  it('stops whoever saves without end, guests of a link together', async () => {
    const guest = new Visitor(await owner.share(id, 'edit'));
    const answers: number[] = [];
    for (let i = 0; i < 22; i++) answers.push((await save(`${i}`, guest)).status);
    expect(answers).toEqual([...Array(20).fill(200), 429, 429]);
    // The owner still can.
    expect((await save('قبل الاجتماع')).status).toBe(200);
  });

  it('does not read a board that has no slot left', async () => {
    await fillSlots(MAX_NAMED_VERSIONS);
    const { $client: client } = await getDb();
    const { execute } = client;
    const asked: string[] = [];
    client.execute = ((...args: Parameters<typeof execute>) => {
      asked.push(JSON.stringify(args[0]));
      return execute.apply(client, args);
    }) as typeof execute;
    expect((await save('x')).status).toBe(413);
    client.execute = execute;
    expect(asked.length).toBeGreaterThan(0);
    expect(asked.join('\n')).not.toMatch(/element/);
  });
});

describe('opening a version', () => {
  it('sends a big one unpacked and in small pieces', async () => {
    const big = (i: number) => shape(`e${i}`, { title: { ar: 'المرحلة الأولى '.repeat(400), en: '' } });
    const many = Array.from({ length: 450 }, (_, i) => big(i));
    await owner.sync(id, { since: 1, elements: many.slice(0, 225) });
    await owner.sync(id, { since: 2, elements: many.slice(225) });
    const { data } = await save('كبيرة');
    const res = await owner.raw('GET', `/api/drawings/${id}/versions/${data.item.id}`);
    expect(res.headers.get('content-type')).toBe('application/json; charset=utf-8');
    expect(res.headers.get('cache-control')).toBe('private, no-store');
    // Next would remove it, and the browser would take packed bytes for JSON.
    expect(res.headers.get('content-encoding')).toBeNull();

    // The hosting refuses more than 4.5 MB in one piece.
    const pieces: Uint8Array<ArrayBuffer>[] = [];
    for await (const piece of res.body as unknown as AsyncIterable<Uint8Array<ArrayBuffer>>) pieces.push(piece);
    expect(Math.max(...pieces.map((piece) => piece.length))).toBeLessThan(1_000_000);
    const text = await new Blob(pieces).text();
    expect(Buffer.byteLength(text)).toBeGreaterThan(5_000_000);
    const content = JSON.parse(text) as VersionContent;
    expect(content).toMatchObject({ settings: SETTINGS, title: 'لوحة' });
    expect(content.elements).toHaveLength(451);
    expect(content.elements).toContainEqual(many[7]);
  });
});
