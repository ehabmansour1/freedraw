import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { keyOf, linkScope } from '@/sync/account';
import { getBoard, insertBoard } from '@/sync/idb';
import { findPlace } from '@/sync/places';
import { newBoard } from '@/sync/slice';
import { freshDatabase, shape, signUp, Visitor } from './server-kit';
import { device, openBrowser, type Network } from './sync-device';

vi.mock('idb', async () => (await import('./sync-device')).idb);

let cleanUp: () => Promise<void>;
let net: Network;
let id: string;
let token: string;
beforeAll(async () => {
  cleanUp = await freshDatabase();
  const owner = await signUp('سلمى');
  id = await owner.board();
  await owner.sync(id, { elements: Array.from({ length: 60 }, (_, i) => shape(`s${i}`)) });
  token = await owner.share(id, 'edit');
});
afterAll(async () => {
  vi.unstubAllGlobals();
  await cleanUp();
});
beforeEach(() => {
  vi.unstubAllGlobals();
  device.clear();
  net = openBrowser(new Visitor());
});

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const open = (signal?: AbortSignal) => findPlace({ boardId: id, shareToken: token, signal });
const here = () => getBoard(keyOf(linkScope(token), id));

describe('opening a board this device does not have yet', () => {
  it('happens once when several pages ask at the same moment', async () => {
    net.delay = 300;
    const first = open();
    await wait(150);
    const places = await Promise.all([first, open(), open()]);
    expect(places.map((place) => place.board.count)).toEqual([60, 60, 60]);
    expect(net.count('/sync')).toBe(1);
  });

  it('also comes to an end in a browser that cannot give turns', async () => {
    vi.stubGlobal('navigator', {});
    net.delay = 300;
    const first = open();
    await wait(150);
    const places = await Promise.all([first, open()]);
    expect(places.map((place) => place.board.count)).toEqual([60, 60]);
    expect(net.count('/sync')).toBeLessThan(6);
  });

  it('stops when nobody waits for it any more, and the next page can have it', async () => {
    net.delay = 100;
    const left = new AbortController();
    const first = open(left.signal);
    const second = open();
    setTimeout(() => left.abort(), 30);
    await expect(first).rejects.toMatchObject({ name: 'AbortError' });
    expect((await second).board.count).toBe(60);
    await wait(250);
    expect(net.count('/sync')).toBe(2);
  });

  it('does not even begin when the person has left while it waited for its turn', async () => {
    net.delay = 100;
    const left = new AbortController();
    const first = open();
    const second = open(left.signal);
    setTimeout(() => left.abort(), 30);
    await expect(second).rejects.toMatchObject({ name: 'AbortError' });
    await first;
    expect(net.count('/sync')).toBe(1);
  });

  it('works in a browser without AbortSignal.any, with and without a copy on the device', async () => {
    const { any } = AbortSignal;
    Reflect.deleteProperty(AbortSignal, 'any');
    try {
      expect((await open(new AbortController().signal)).board.count).toBe(60);
      const left = new AbortController();
      device.clear();
      net.delay = 100;
      const opening = open(left.signal);
      setTimeout(() => left.abort(), 20);
      await expect(opening).rejects.toMatchObject({ name: 'AbortError' });
    } finally {
      AbortSignal.any = any;
    }
  });

  it('does not wait for ever for a page that fell asleep', async () => {
    const asleep = new AbortController();
    const lock = navigator.locks.request(`freedraw:${keyOf(linkScope(token), id)}:open`, () => new Promise<void>((resolve) => {
      asleep.signal.addEventListener('abort', () => resolve());
    }));
    const real = AbortSignal.timeout.bind(AbortSignal);
    const limit = vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => real(ms / 1000));
    try {
      const opening = open();
      await wait(100);
      limit.mockRestore();
      expect((await opening).board.count).toBe(60);
    } finally {
      asleep.abort();
      await lock;
    }
  });

  it('says that the board is missing, and leaves nothing behind', async () => {
    await expect(findPlace({ boardId: 'nothing', shareToken: token })).rejects.toMatchObject({ problem: 'missing' });
    expect(await getBoard(keyOf(linkScope(token), 'nothing'))).toBeUndefined();
  });
});

it('opens a board that was drawn on here before the server ever answered', async () => {
  await insertBoard(newBoard(linkScope(token), id, { remote: true, role: 'edit', count: 1, unsent: 1 }), [shape('mine')], []);
  net.refuse = () => ({ status: 0 });
  expect((await open()).board).toMatchObject({ count: 1, unsent: 1 });
  expect(net.asked).toEqual([]);
  expect(await here()).toBeDefined();
});
