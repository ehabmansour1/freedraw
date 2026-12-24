import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { El, ImageEl } from '@/engine/types';
import { Remote } from '@/sync/remote';
import { Speaker } from '@/sync/speaker';
import { troubleOf, type NetState } from '@/sync/status';
import type { StoredBoard } from '@/sync/slice';
import type { Peer, SyncRequest, SyncResponse } from '@/sync/types';
import { MemoryVault } from '@/sync/vault';
import { EVERY_TYPE, SETTINGS, shape } from './server-kit';
import { picture } from './sync-device';
import { storedBoard } from './sync-world';

/* When one open board talks to the server, and what it says about it. The server is made of paper, the clock is ours. */

const SECOND = 1000;
const person = (n: number): Peer => ({ id: `p${n}`, name: 'م', color: '#000', cursor: null, selection: [], seen: 0 });
const imageEl = (n: number): ImageEl => ({ ...(EVERY_TYPE.find((el) => el.type === 'image') as ImageEl), id: `image${n}`, fileId: picture(n).id });

let presenting = false;
let answers: Partial<SyncResponse>;
let requests: SyncRequest[];
let uploads: string[];
let refusePicture: { status: number; code: string } | null;

function desk(change: Partial<StoredBoard> = {}) {
  const vault = MemoryVault.of(storedBoard('b', 'dev', { role: 'owner', shareMode: 'off', since: 1, ...change }));
  let net: NetState = {
    reach: 'ok', stop: null, unsent: false, refused: { invalid: 0, limit: 0 }, role: change.role ?? 'owner', shareMode: change.shareMode ?? 'off', assisted: false, peers: [],
  };
  const speaker = new Speaker(new Remote(vault, { id: 'b' }), '', {
    key: () => 'dev/b', client: () => 'dev', vault: () => vault, net: () => net,
    setNet: (patch) => void (net = { ...net, ...patch }),
    selection: () => [], presenting: () => presenting, received: async () => undefined, settled: () => undefined, vanished: async () => undefined,
    failed: async (error) => { throw error; },
  });
  let made = 0;
  const put = (el: El = shape(`e${++made}`)) =>
    vault.update('all', (s) => {
      s.setPending(el.id, { base: null, sent: null, refused: null });
      s.setEl(el);
    });
  /** A stroke, the way the editor hands it over. */
  const draw = async () => {
    await put();
    speaker.sendSoon(true);
  };
  return { vault, speaker, put, draw, net: () => net, trouble: () => troubleOf(net, 'ok', true) };
}
const sent = () => requests.filter((request) => request.elements?.length).length;

beforeEach(() => {
  vi.useFakeTimers({ now: 1_800_000_000_000 });
  vi.stubGlobal('document', { hidden: false });
  presenting = false;
  answers = {};
  requests = [];
  uploads = [];
  refusePicture = null;
  vi.stubGlobal('fetch', async (path: string, { method, body }: RequestInit) => {
    if (method === 'PUT') {
      uploads.push(path.split('/').at(-1)!);
      return refusePicture ? new Response(JSON.stringify({ error: refusePicture.code }), { status: refusePicture.status }) : new Response('{}');
    }
    const request = JSON.parse(body as string) as SyncRequest;
    requests.push(request);
    const accepted = request.elements && { accepted: { elements: request.elements.map(({ el }) => el.id) } };
    return Response.json({ rev: 1 + requests.length, elements: [], title: 'لوحة', settings: SETTINGS, role: 'owner', shareMode: 'off', peers: [], ...accepted, ...answers });
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('a private board', () => {
  it('costs few requests while somebody draws, and says that it is still saving', async () => {
    const { speaker, draw, net } = desk();
    speaker.lead();
    await vi.advanceTimersByTimeAsync(0);
    requests.length = 0;
    for (let i = 0; i < 30; i++) {
      await draw();
      expect(net().unsent).toBe(true);
      await vi.advanceTimersByTimeAsync(2 * SECOND);
    }
    expect(requests.length).toBeLessThanOrEqual(3);
    await vi.advanceTimersByTimeAsync(8 * SECOND);
    expect(net().unsent).toBe(false);
    expect(requests.flatMap((request) => request.elements ?? [])).toHaveLength(30);
  });

  it('sends at once when the page is left', async () => {
    const { speaker, draw, net } = desk();
    speaker.lead();
    await vi.advanceTimersByTimeAsync(0);
    await draw();
    await speaker.run(false);
    expect(sent()).toBe(1);
    expect(net().unsent).toBe(false);
    // Nothing is sent twice when the time is up.
    await vi.advanceTimersByTimeAsync(30 * SECOND);
    expect(sent()).toBe(1);
  });
});

it('has the last change at hand when the page closes from one moment to the next', async () => {
  const { speaker, draw } = desk();
  speaker.lead();
  await vi.advanceTimersByTimeAsync(0);
  await draw();
  await vi.advanceTimersByTimeAsync(20);
  expect(sent()).toBe(0);
  speaker.farewell();
  expect(sent()).toBe(1);
});

describe('a shared board', () => {
  it('shows a stroke to the other person within about two seconds', async () => {
    answers = { shareMode: 'edit', role: 'edit', peers: [person(1)] };
    const { speaker, draw } = desk({ shareMode: 'edit', role: 'edit' });
    speaker.lead();
    await vi.advanceTimersByTimeAsync(0);
    await draw();
    await vi.advanceTimersByTimeAsync(800);
    expect(sent()).toBe(1);
    // The other one asks this often while there is something to see.
    requests.length = 0;
    await vi.advanceTimersByTimeAsync(15 * SECOND);
    expect(requests.length).toBeGreaterThanOrEqual(5);
  });

  it('is asked and written more rarely by a whole class', async () => {
    const class30 = Array.from({ length: 29 }, (_, n) => person(n));
    answers = { shareMode: 'edit', role: 'edit', peers: class30 };
    const { speaker, draw } = desk({ shareMode: 'edit', role: 'edit' });
    speaker.lead();
    await vi.advanceTimersByTimeAsync(0);
    requests.length = 0;
    for (let i = 0; i < 30; i++) {
      await draw();
      await vi.advanceTimersByTimeAsync(2 * SECOND);
    }
    expect(requests.length).toBeLessThanOrEqual(9);
  });
});

describe('a link that only allows looking now', () => {
  it('goes on saying that something here never reached the board', async () => {
    answers = { role: 'view', shareMode: 'view' };
    const { speaker, put, net, trouble } = desk({ role: 'view', shareMode: 'view' });
    await put();
    speaker.lead();
    for (let i = 0; i < 3; i++) {
      await vi.advanceTimersByTimeAsync(15 * SECOND);
      expect(net().unsent).toBe(true);
      expect(trouble()).toEqual({ kind: 'read_only' });
    }
    expect(sent()).toBe(0);
    // Editing is allowed again: it goes up without anybody doing anything.
    answers = { role: 'edit', shareMode: 'edit' };
    await vi.advanceTimersByTimeAsync(15 * SECOND);
    expect(sent()).toBe(1);
    expect(net()).toMatchObject({ unsent: false, stop: null });
    speaker.yield();
  });

  it('does not bother somebody who has only looked', async () => {
    answers = { role: 'view', shareMode: 'view' };
    const { speaker, net, trouble } = desk({ role: 'view', shareMode: 'view' });
    speaker.lead();
    await vi.advanceTimersByTimeAsync(20 * SECOND);
    expect(net().unsent).toBe(false);
    expect(trouble()).toBeNull();
    speaker.yield();
  });
});

describe('a picture a full board has no room for', () => {
  const full = async () => {
    refusePicture = { status: 413, code: 'limit' };
    const all = desk();
    await all.put(imageEl(1));
    await all.vault.addFiles([picture(1), picture(2)], true);
    all.speaker.lead();
    await vi.advanceTimersByTimeAsync(0);
    return all;
  };

  it('keeps waiting, and the person is told', async () => {
    const { vault, net, trouble } = await full();
    expect(await vault.uploads()).toEqual([picture(1).id, picture(2).id]);
    expect(net().unsent).toBe(true);
    // Only one of the two is on the board.
    expect(trouble()).toEqual({ kind: 'full', count: 1 });
  });

  it('is sent again only when somebody asks for it', async () => {
    const { speaker, draw, trouble, vault } = await full();
    expect(uploads).toHaveLength(2);
    await draw();
    await vi.advanceTimersByTimeAsync(10 * SECOND);
    expect(sent()).toBe(2);
    expect(uploads).toHaveLength(2);
    expect(trouble()).toEqual({ kind: 'full', count: 1 });
    refusePicture = null;
    await speaker.again();
    expect(uploads).toHaveLength(4);
    expect(await vault.uploads()).toEqual([]);
    expect(trouble()).toBeNull();
  });

  it('is not missed any more once it is deleted', async () => {
    const { speaker, put, trouble } = await full();
    await put({ ...imageEl(1), deleted: true, version: 2, nonce: 9 });
    await speaker.run(false);
    expect(trouble()).toBeNull();
  });

  it('does not keep the others from being sent when the server cannot read it at all', async () => {
    refusePicture = { status: 415, code: 'unsupported' };
    const { speaker, vault } = desk();
    await vault.addFiles([picture(1), picture(2)], true);
    speaker.lead();
    await vi.advanceTimersByTimeAsync(0);
    expect(uploads).toHaveLength(2);
    expect(await vault.uploads()).toEqual([]);
  });
});
