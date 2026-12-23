import { eq, sql } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ImageEl } from '@/engine/types';
import { getDb } from '@/server/db';
import { MAX_IMAGE, MAX_IMAGES } from '@/server/limits';
import { file } from '@/server/schema';
import { EVERY_TYPE, freshDatabase, shape, signUp, Visitor } from './server-kit';

const DAY = 24 * 60 * 60_000;

/** The first bytes decide the type; the rest only has to survive the trip. */
const picture = (head: number[], size = 64) => {
  const bytes = new Uint8Array(size).map((_, i) => (i * 31) % 256);
  bytes.set(head);
  return bytes;
};
const text = (s: string) => [...s].map((c) => c.charCodeAt(0));
const PNG = picture([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const JPEG = picture([0xff, 0xd8, 0xff, 0xe0]);
const WEBP = picture([...text('RIFF'), 1, 2, 3, 4, ...text('WEBP')]);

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

const put = async (name: string, body: Uint8Array, who = owner) =>
  (await who.raw('PUT', `/api/drawings/${id}/files/${name}`, body)).status;
const bytesOf = async (res: Response) => new Uint8Array(await res.arrayBuffer());

describe('pictures', () => {
  it('stores and serves the three formats by what the bytes show', async () => {
    for (const [name, body, mime] of [['a', PNG, 'image/png'], ['b', JPEG, 'image/jpeg'], ['c', WEBP, 'image/webp']] as const) {
      expect(await put(name, body)).toBe(200);
      const res = await owner.raw('GET', `/api/drawings/${id}/files/${name}`);
      expect(await bytesOf(res)).toEqual(body);
      expect(res.headers.get('content-type')).toBe(mime);
      expect(res.headers.get('x-content-type-options')).toBe('nosniff');
      expect(res.headers.get('cache-control')).toBe('private, max-age=31536000, immutable');
    }
  });

  it('refuses everything else', async () => {
    expect(await put('svg', new TextEncoder().encode('<svg onload="alert(1)"/>'))).toBe(415);
    expect(await put('gif', picture(text('GIF89a')))).toBe(415);
    expect(await put('empty', new Uint8Array())).toBe(415);
    expect(await put('big', picture([0xff, 0xd8, 0xff], MAX_IMAGE + 1))).toBe(413);
    expect(await put('max', picture([0xff, 0xd8, 0xff], MAX_IMAGE))).toBe(200);
    expect(await put('bad%20name', PNG)).toBe(400);
  });

  it('never replaces a picture', async () => {
    await put('a', PNG);
    expect(await put('a', JPEG)).toBe(200);
    expect(await bytesOf(await owner.raw('GET', `/api/drawings/${id}/files/a`))).toEqual(PNG);
  });

  it('follows the role of the link', async () => {
    await put('a', PNG);
    const viewer = new Visitor(await owner.share(id, 'view'));
    expect((await viewer.raw('GET', `/api/drawings/${id}/files/a`)).status).toBe(200);
    expect(await put('b', PNG, viewer)).toBe(403);
    await owner.share(id, 'edit');
    expect(await put('b', PNG, viewer)).toBe(200);
    await owner.share(id, 'off');
    expect((await viewer.raw('GET', `/api/drawings/${id}/files/a`)).status).toBe(404);
  });

  it('makes room on a full board only from pictures nobody shows', async () => {
    const db = await getDb();
    const image = EVERY_TYPE.find((el): el is ImageEl => el.type === 'image')!;
    const start = Date.now();
    vi.useFakeTimers({ toFake: ['Date'], now: start });
    for (const name of ['drawn', 'versioned', 'unused']) await put(name, PNG);
    await owner.sync(id, { elements: [{ ...image, id: 'i1', fileId: 'drawn' }, { ...image, id: 'i2', fileId: 'versioned' }] });
    await owner.call('POST', `/api/drawings/${id}/versions`, { name: 'x' });
    await owner.sync(id, { since: 1, elements: [{ ...image, id: 'i2', fileId: 'versioned', version: 2, deleted: true }] });
    await db.run(sql`
      insert into ${file} (drawing_id, id, mime, created_at, data)
      with recursive n(i) as (select 1 union all select i + 1 from n where i < ${MAX_IMAGES - 3})
      select ${id}, 'new' || i, 'image/png', ${start + 2 * DAY}, x'00' from n`);

    // Everything may still be needed on the first day.
    expect(await put('next', PNG)).toBe(413);
    expect(await put('drawn', PNG)).toBe(200);
    vi.setSystemTime(start + 2 * DAY);
    expect(await put('next', PNG)).toBe(200);
    const names = (await db.select({ id: file.id }).from(file).where(eq(file.drawingId, id))).map((row) => row.id);
    expect(names).toHaveLength(MAX_IMAGES);
    expect(names).toEqual(expect.arrayContaining(['drawn', 'versioned', 'next']));
    expect(names).not.toContain('unused');
  });
});

describe('thumbnails', () => {
  it('stands for the revision it was saved at', async () => {
    const path = `/api/drawings/${id}/thumb`;
    expect((await owner.raw('GET', path)).status).toBe(404);
    await owner.sync(id, { elements: [shape('a')] });
    expect((await owner.call('PUT', path, WEBP)).data).toEqual({ thumbRev: 1 });
    await owner.sync(id, { since: 1, elements: [shape('b')] });
    expect((await owner.call('GET', `/api/drawings/${id}`)).data).toMatchObject({ item: { rev: 2, thumbRev: 1 } });
    expect((await owner.call('PUT', path, PNG)).data).toEqual({ thumbRev: 2 });
    const res = await owner.raw('GET', `${path}?v=2`);
    expect(await bytesOf(res)).toEqual(PNG);
    expect(res.headers.get('cache-control')).toContain('immutable');
    expect((await owner.raw('GET', path)).headers.get('cache-control')).toBe('private, no-cache');
  });

  it('is the preview of a shared link, with a fallback', async () => {
    const token = await owner.share(id, 'view');
    const preview = () => new Visitor().raw('GET', `/api/share/${token}/image`);
    const fallback = await preview();
    expect(fallback.headers.get('content-type')).toBe('image/webp');
    expect((await bytesOf(fallback)).length).toBeGreaterThan(10_000);
    await owner.sync(id, { elements: [shape('a')] });
    await owner.raw('PUT', `/api/drawings/${id}/thumb`, JPEG);
    const res = await preview();
    expect(await bytesOf(res)).toEqual(JPEG);
    expect(res.headers.get('content-type')).toBe('image/jpeg');
    expect(res.headers.getSetCookie()).toEqual([]);
  });

  it('is not shown any more once everything on the board is deleted', async () => {
    const viewer = new Visitor(await owner.share(id, 'view'));
    const saved = async () => [
      await bytesOf(await new Visitor().raw('GET', `/api/share/${viewer.token}/image`)),
      (await viewer.raw('GET', `/api/drawings/${id}/thumb`)).status,
    ];
    await owner.sync(id, { elements: [shape('a')] });
    await owner.raw('PUT', `/api/drawings/${id}/thumb`, JPEG);
    expect(await saved()).toEqual([JPEG, 200]);
    await owner.sync(id, { since: 1, elements: [shape('a', { version: 2, deleted: true })] });
    const [preview, status] = await saved();
    expect(preview).not.toEqual(JPEG);
    expect(status).toBe(404);
  });
});
