import { inflateRawSync } from 'node:zlib';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { El, ImageEl, Scene } from '@/engine/types';
import { accountState, DEVICE, forgetAccount, keyOf, linkScope, refreshAccount, scopeOf } from '@/sync/account';
import { claimDeviceBoards, createBoard, deviceBoards, exportAll, renameBoard, trashBoard, unsentGuestWork } from '@/sync/boards';
import { boardsIn, DeviceVault, getBoard, insertBoard, readBoard } from '@/sync/idb';
import { askServer, listState, together } from '@/sync/list';
import { inTurn } from '@/sync/locks';
import { fetchPictures, withAllPictures } from '@/sync/pictures';
import { newBoard, type StoredBoard } from '@/sync/slice';
import type { DrawingMeta } from '@/sync/types';
import { uploadBoard } from '@/sync/upload';
import { EVERY_TYPE, freshDatabase, SETTINGS, shape, signUp, uniqueId, type Visitor } from './server-kit';
import { device, openBrowser, picture, type Network } from './sync-device';

vi.mock('idb', async () => (await import('./sync-device')).idb);
vi.mock('@/lib/auth-client', async () => (await import('./sync-device')).signedIn);

/* The boards of a person on this device and in the account, with a real server behind a bad line. */

let cleanUp: () => Promise<void>;
let me: Visitor;
let net: Network;
beforeAll(async () => {
  cleanUp = await freshDatabase();
});
afterAll(async () => {
  vi.unstubAllGlobals();
  await cleanUp();
});
beforeEach(async () => {
  device.clear();
  me = await signUp('سلمى');
  net = openBrowser(me);
  await refreshAccount();
});

const scope = () => scopeOf(accountState().account);
const mine = (id: string) => getBoard(keyOf(scope(), id));
const onServer = async (id: string, who = me) => (await who.sync(id, {})).data.elements?.filter((el) => !el.deleted) ?? [];
const imageEl = (n: number): ImageEl => ({ ...(EVERY_TYPE.find((el) => el.type === 'image') as ImageEl), id: `image${n}`, fileId: picture(n).id, deleted: false });
const scene = (elements: El[], pictures: number[] = [], title = 'لوحة'): Scene => ({
  format: 'freedraw', v: 1, title, settings: SETTINGS, elements, files: Object.fromEntries(pictures.map((n) => [picture(n).id, picture(n)])),
});
const drawGuestBoard = (id: string, change: Partial<StoredBoard> = {}, elements: El[] = [shape('s1')]) =>
  insertBoard(newBoard(DEVICE, id, { title: id, count: elements.length, unsent: elements.length, ...change }), elements, []);
const titles = (boards: readonly StoredBoard[]) => boards.map((b) => b.title).sort();

/** Names and contents of a ZIP file. */
async function unzip(file: Blob): Promise<Record<string, Scene>> {
  const bytes = Buffer.from(await file.arrayBuffer());
  const files: Record<string, Scene> = {};
  for (let at = 0; bytes.readUInt32LE(at) === 0x04034b50; ) {
    const [packed, label] = [bytes.readUInt32LE(at + 18), bytes.readUInt16LE(at + 26)];
    const start = at + 30 + label;
    files[bytes.toString('utf8', at + 30, start)] = JSON.parse(inflateRawSync(bytes.subarray(start, start + packed)).toString()) as Scene;
    at = start + packed;
  }
  return files;
}

describe('the list of the account', () => {
  it('does not take a board away that was made while the list was on its way', async () => {
    let id = '';
    net.onTheWay = async (request) => {
      if (id || !request.includes('?view=all')) return;
      // The answer is written, but has not arrived.
      id = 'pending';
      id = await createBoard({ title: 'جديدة' });
      await uploadBoard(keyOf(scope(), id));
    };
    await askServer();
    expect(id).not.toBe('');
    expect(await mine(id)).toMatchObject({ remote: true, title: 'جديدة' });
    expect(titles(listState().boards)).toEqual(['جديدة']);
  });

  it('takes a board away that was deleted elsewhere, unless there is unsent work in it', async () => {
    const [gone, kept] = [await me.board('محذوفة'), await me.board('فيها جديد')];
    await askServer();
    await new DeviceVault(keyOf(scope(), kept)).update('all', (s) => {
      s.setPending('s1', { base: null, sent: null, refused: null });
      s.setEl(shape('s1'));
    });
    for (const id of [gone, kept]) {
      await me.call('PATCH', `/api/drawings/${id}`, { trashed: true });
      await me.call('DELETE', `/api/drawings/${id}`);
    }
    await askServer();
    expect(await mine(gone)).toBeUndefined();
    expect(await mine(kept)).toBeDefined();
    expect(await onServer(kept)).toHaveLength(1);
  });

  it('keeps a missing board when the server gives no clear answer about it', async () => {
    const id = await me.board('باقية');
    await askServer();
    net.refuse = (request) => (request.endsWith(`/api/drawings/${id}`) ? { status: 503, error: 'server' } : undefined);
    const { raw } = me;
    // A list that has forgotten the board.
    vi.spyOn(me, 'raw').mockImplementation((method, path, ...rest) =>
      path.includes('?view=') ? Promise.resolve(Response.json({ items: [] })) : raw.call(me, method, path, ...rest));
    await askServer();
    expect(await mine(id)).toBeDefined();
  });

  it('names a board once while it moves from the guest to the account', () => {
    const guest = newBoard(DEVICE, 'a', { title: 'ضيف', unsent: 2, remote: true, claim: { user: 'u', id: 'a' } });
    const elsewhere = newBoard(DEVICE, 'b', { title: 'باسم آخر', claim: { user: 'u', id: 'b2' } });
    const waiting = newBoard(DEVICE, 'c', { title: 'لأحد آخر' });
    const own = (id: string, since: number) => newBoard('user:u', id, { remote: true, since, title: `حساب ${id}` });
    // The server lists it already, but the drawing is still with the guest board.
    expect(titles(together([own('a', 0), own('b2', 0), own('d', 0)], [guest, elsewhere, waiting]))).toEqual(['باسم آخر', 'حساب d', 'ضيف', 'لأحد آخر']);
    // Read just before and just after the last step of the move.
    expect(titles(together([own('a', 3)], [guest]))).toEqual(['حساب a']);
  });
});

it('puts a board into the trash after the page that was just left has sent its work, which would bring it back', async () => {
  const id = await createBoard({ scene: scene([shape('s1')]) });
  await vi.waitUntil(async () => (await onServer(id)).length === 1);
  let sent: (() => void) | undefined;
  const page = inTurn(keyOf(scope(), id), () => new Promise<void>((resolve) => (sent = resolve)));
  await vi.waitUntil(() => sent);
  await trashBoard(id);
  await new Promise((resolve) => setTimeout(resolve, 150));
  expect(net.count('PATCH')).toBe(0);
  sent?.();
  await page;
  await vi.waitUntil(() => net.count('PATCH') === 1);
});

describe('all boards in one file', () => {
  it('holds boards made on another device after the list was last fetched', async () => {
    const id = await me.board('من جهاز آخر');
    await me.sync(id, { elements: [shape('s1')] });
    const { file, missing, listKnown } = await exportAll();
    expect({ missing, listKnown }).toEqual({ missing: [], listKnown: true });
    const files = await unzip(file!);
    expect(Object.keys(files)).toEqual(['من جهاز آخر.freedraw']);
    expect(files['من جهاز آخر.freedraw'].elements).toHaveLength(1);
  });

  it('names the boards that could not be read, and still holds the others', async () => {
    const [good, bad, old] = [await me.board('تامة'), await me.board('لم تصل'), await me.board('قديمة هنا')];
    for (const id of [good, bad, old]) await me.sync(id, { elements: [shape('s1')] });
    await exportAll().then(({ missing }) => expect(missing).toEqual([]));
    await me.sync(old, { elements: [shape('s2')] });
    device.clear();
    await askServer();
    // The older state of this one is here, the newer one cannot be had.
    await insertBoard(newBoard(scope(), old, { title: 'قديمة هنا', remote: true, since: 1, count: 1 }), [], []);
    net.refuse = (request) => (request.includes('/sync') && !request.includes(good) ? { status: 500, error: 'server' } : undefined);
    const { file, missing, listKnown } = await exportAll();
    expect(missing.sort()).toEqual(['قديمة هنا', 'لم تصل']);
    expect(listKnown).toBe(true);
    expect(Object.keys(await unzip(file!)).sort()).toEqual(['تامة.freedraw', 'قديمة هنا.freedraw']);
  });

  it('names a board whose picture cannot be had', async () => {
    const id = await me.board('فيها صورة');
    await me.sync(id, { elements: [imageEl(1)] });
    const { file, missing } = await exportAll();
    expect(missing).toEqual(['فيها صورة']);
    expect(file).not.toBeNull();
  });

  it('goes on without a connection, and says that there may be more', async () => {
    await createBoard({ scene: scene([shape('s1')], [], 'على هذا الجهاز') });
    net.refuse = () => ({ status: 0 });
    const { file, missing, listKnown } = await exportAll();
    expect({ missing, listKnown }).toEqual({ missing: [], listKnown: false });
    expect(Object.keys(await unzip(file!))).toEqual(['على هذا الجهاز.freedraw']);
  });

  it('is no file at all when nothing could be read', async () => {
    await me.board('بعيدة');
    await askServer();
    net.refuse = () => ({ status: 0 });
    expect(await exportAll()).toEqual({ file: null, missing: ['بعيدة'], listKnown: false });
  });
});

describe('boards of a guest', () => {
  let first: string;
  beforeEach(async () => {
    first = uniqueId();
    await drawGuestBoard(first, { title: 'الأولى', updatedAt: 5 });
    await drawGuestBoard(uniqueId(), { title: 'الثانية', updatedAt: 9 });
    await drawGuestBoard(uniqueId(), {}, []);
    await drawGuestBoard(uniqueId(), { trashedAt: Date.now() });
  });

  it('are named, the newest first, without empty ones and the trash', async () => {
    expect((await deviceBoards()).map((b) => b.title)).toEqual(['الثانية', 'الأولى']);
  });

  it('stay where they are when somebody else signs in, until they say yes', async () => {
    await askServer();
    expect(await boardsIn(DEVICE)).toHaveLength(4);
    expect((await me.call<{ items: DrawingMeta[] }>('GET', '/api/drawings?view=all')).data.items).toEqual([]);
    expect(await claimDeviceBoards()).toBe(4);
    expect(await boardsIn(DEVICE)).toEqual([]);
    expect(await onServer(first)).toHaveLength(1);
  });

  it('all go on to the account when a move was interrupted after the first', async () => {
    let creations = 0;
    net.refuse = (request) => (request === 'POST /api/drawings' && ++creations > 1 ? { status: 0 } : undefined);
    expect(await claimDeviceBoards()).toBe(1);
    expect(await boardsIn(DEVICE)).toHaveLength(3);
    net.refuse = () => undefined;
    await askServer();
    expect(await boardsIn(DEVICE)).toEqual([]);
  });

  it('do not follow another account that signs in after an interrupted move', async () => {
    net.refuse = (request) => (request.startsWith('POST') ? { status: 0 } : undefined);
    expect(await claimDeviceBoards()).toBe(0);
    net.refuse = () => undefined;
    net.visitor = await signUp('عمر');
    forgetAccount();
    await refreshAccount();
    await askServer();
    expect(await boardsIn(DEVICE)).toHaveLength(4);
    expect(net.count('POST')).toBe(1);
  });

  it('are renamed where the drawing is while they move', async () => {
    await me.board('الأولى', first);
    await askServer();
    expect(await mine(first)).toMatchObject({ since: 0 });
    await renameBoard(first, 'اسم جديد');
    expect(await getBoard(keyOf(DEVICE, first))).toMatchObject({ title: 'اسم جديد' });
  });
});

describe('a board that starts over', () => {
  it('takes its pictures along when it was deleted elsewhere', async () => {
    const id = await createBoard({ scene: scene([shape('s1'), imageEl(1)], [1]) });
    const key = keyOf(scope(), id);
    const stored = async () => (await me.raw('GET', `/api/drawings/${id}/files/${picture(1).id}`)).status === 200;
    await vi.waitUntil(stored);
    await me.call('PATCH', `/api/drawings/${id}`, { trashed: true });
    await me.call('DELETE', `/api/drawings/${id}`);
    await new DeviceVault(key).update('all', (s) => {
      s.setPending('s2', { base: null, sent: null, refused: null });
      s.setEl(shape('s2'));
    });
    expect(await stored()).toBe(false);
    await uploadBoard(key);
    expect(await onServer(id)).toHaveLength(3);
    expect(await stored()).toBe(true);
  });
});

describe('what a guest drew behind a link', () => {
  const token = 'l'.repeat(24);
  const linked = (change: Partial<StoredBoard>) =>
    insertBoard(newBoard(linkScope(token), 'theirs', { title: 'لوحة غيري', remote: true, role: 'edit', since: 4, count: 2, ...change }), [shape('s1'), imageEl(1)], [picture(1)]);

  it('can be saved as a board of their own when the link is dead', async () => {
    await linked({ unsent: 1 });
    const work = (await unsentGuestWork(token))!;
    expect(work).toMatchObject({ id: 'theirs', title: 'لوحة غيري', count: 1 });
    const id = await work.save();
    const copy = (await readBoard(keyOf(scope(), id)))!;
    expect(copy.board).toMatchObject({ title: 'لوحة غيري', count: 2 });
    expect(await new DeviceVault(copy.board.key).files([picture(1).id])).toHaveLength(1);
    expect(await getBoard(keyOf(linkScope(token), 'theirs'))).toBeUndefined();
    expect(await unsentGuestWork(token)).toBeNull();
  });

  it('is nothing when the board has all of it', async () => {
    await linked({ unsent: 0 });
    expect(await unsentGuestWork(token)).toBeNull();
    expect(await unsentGuestWork('x'.repeat(24))).toBeNull();
  });

  it('stays where it is when the device cannot store the copy', async () => {
    await linked({ unsent: 1 });
    const work = (await unsentGuestWork(token))!;
    device.full = true;
    try {
      await work.save();
    } finally {
      device.full = false;
    }
    expect(await getBoard(keyOf(linkScope(token), 'theirs'))).toBeDefined();
  });
});

describe('a copy made before all pictures have arrived', () => {
  it('waits for them, and counts those that cannot be had', async () => {
    const id = await me.board();
    for (const n of [1, 2]) await me.raw('PUT', `/api/drawings/${id}/files/${picture(n).id}`, Buffer.from(picture(n).dataUrl.split(',')[1], 'base64'));
    const early = scene([1, 2, 3].map(imageEl), [1]);
    const { scene: whole, missing } = await withAllPictures(early, { id });
    expect(Object.keys(whole.files).sort()).toEqual([picture(1).id, picture(2).id]);
    expect(whole.files[picture(2).id].dataUrl).toBe(picture(2).dataUrl);
    expect(missing).toBe(1);
    // The pictures that are here already are not fetched again.
    expect(net.count(picture(1).id)).toBe(0);
    const again = scene([imageEl(1)], [1]);
    expect(await withAllPictures(again, { id })).toEqual({ scene: again, missing: 0 });
  });

  it('fetches only a few at a time', async () => {
    let now = 0;
    let most = 0;
    net.onTheWay = async () => {
      most = Math.max(most, ++now);
      await new Promise((resolve) => setTimeout(resolve, 5));
      now--;
    };
    expect(await fetchPictures({ id: 'none' }, Array.from({ length: 12 }, (_, n) => picture(n).id))).toEqual({});
    expect(net.count('/files/')).toBe(12);
    expect(most).toBe(4);
  });
});
