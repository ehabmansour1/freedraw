import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { El, ShapeEl } from '@/engine/types';
import { getDb } from '@/server/db';
import { receipt } from '@/server/schema';
import { Link, type Send } from '@/sync/link';
import { settle } from '@/sync/replica';
import { Slice, type StoredBoard } from '@/sync/slice';
import type { SyncRequest, SyncResponse } from '@/sync/types';
import { MemoryVault } from '@/sync/vault';
import { SETTINGS, shape } from './server-kit';
import { Device, LINK, newBoard, OWNER, prepareServer, storedBoard, turn, World } from './sync-world';

/*
 * The moments that went wrong while the protocol was made, one by one. The
 * simulation runs into them only now and then.
 */

let cleanUp: () => Promise<void>;
beforeAll(async () => {
  cleanUp = await prepareServer();
});
afterAll(() => cleanUp());

let boards = 0;

/** Two people on a new board that holds one box, "s1", and that both have seen. */
async function twoPeople() {
  const id = `case${++boards}`;
  await newBoard(id);
  const world = new World(id);
  const a = new Device('a', id, { userId: OWNER, token: null }, world);
  const b = new Device('b', id, { userId: null, token: `${LINK}${id}` }, world);
  await a.open();
  await b.open();
  a.tabs[0].editor.getState().put([shape('s1')]);
  await talk(world, a);
  await talk(world, b);
  return { world, a, b };
}

/** Stores what is on the screen and exchanges it, with an answer unless the network loses it. */
async function talk(world: World, device: Device, fate: 'ok' | 'no answer' = 'ok') {
  const [open] = device.tabs;
  await device.commit(open);
  await device.start();
  await world.deliver(world.letters.length - 1, fate);
  await device.round;
  for (const news of open.news.splice(0)) await open.tab.pull(news);
}

const box = (device: Device) => device.tabs[0].editor.getState().base.s1 as ShapeEl;
const change = (device: Device, patch: Partial<ShapeEl>) => device.tabs[0].editor.getState().patch(['s1'], patch as Partial<El>);
const unsent = async (device: Device) => (await device.vault.update([], (s) => s.board.unsent))!;

describe('an answer that never arrives', () => {
  it('does not turn a stored change into a conflict with itself', async () => {
    const { world, a, b } = await twoPeople();
    change(a, { title: { ar: 'من أ', en: '' } });
    await talk(world, a, 'no answer');
    await talk(world, b);
    expect(box(b).title.ar).toBe('من أ');
    change(b, { title: { ar: 'من ب', en: '' } });
    await talk(world, b);
    // A repeats the push. B replaced that very text knowingly, so it must not come back.
    await talk(world, a);
    expect(box(a).title.ar).toBe('من ب');
    expect(await unsent(a)).toBe(0);
    await talk(world, b);
    expect(box(b).title.ar).toBe('من ب');
  });

  it('still merges a new element when the server has forgotten the push', async () => {
    const { world, a, b } = await twoPeople();
    const el = shape('late', { x: 1 });
    const late = (device: Device) => device.tabs[0].editor.getState().base.late as ShapeEl;
    a.tabs[0].editor.getState().put([el]);
    await talk(world, a, 'no answer');
    await (await getDb()).delete(receipt);
    await talk(world, b);
    b.tabs[0].editor.getState().patch(['late'], { x: 500 });
    await talk(world, b);
    a.tabs[0].editor.getState().patch(['late'], { h: 77 });
    await talk(world, a);
    expect(late(a)).toMatchObject({ x: 500, h: 77 });
    await talk(world, a);
    await talk(world, b);
    expect(late(b)).toMatchObject({ x: 500, h: 77 });
    expect(late(b).nonce).toBe(late(a).nonce);
  });
});

describe('a page that closes before its changes were due', () => {
  const texts = (requests: SyncRequest[]) => requests.map((request) => request.elements?.map(({ el }) => (el as ShapeEl).title.ar));

  it('sends them without reading the device, and does not mistake them for new ones later', async () => {
    const { world, a, b } = await twoPeople();
    change(a, { title: { ar: 'آخر كلمة', en: '' } });
    await a.commit(a.tabs[0]);
    await a.link.prepare();
    a.link.farewell();
    // At once: a closing page gets no second moment.
    expect(texts(world.letters.map((letter) => letter.request))).toEqual([['آخر كلمة']]);
    await a.reload();
    await world.deliver(0, 'ok');
    await talk(world, b);
    expect(box(b).title.ar).toBe('آخر كلمة');
    change(b, { title: { ar: 'بعدها', en: '' } });
    await talk(world, b);
    // The next visit repeats the push under its old name. B has seen that text and replaced it.
    await talk(world, a);
    expect(box(a).title.ar).toBe('بعدها');
    expect(await unsent(a)).toBe(0);
  });

  it('chooses anew when more was drawn after it got ready', async () => {
    const { world, a } = await twoPeople();
    for (const ar of ['أولًا', 'ثانيًا']) {
      change(a, { title: { ar, en: '' } });
      await a.commit(a.tabs[0]);
      await a.link.prepare();
    }
    change(a, { title: { ar: 'ثالثًا', en: '' } });
    await a.commit(a.tabs[0]);
    await a.start();
    expect(texts(world.letters.map((letter) => letter.request))).toEqual([['ثالثًا']]);
    // It is under way now, so nothing is left to send at the end.
    await a.link.prepare();
    a.link.farewell();
    expect(world.letters).toHaveLength(1);
    await world.deliver(0, 'ok');
    expect(await unsent(a)).toBe(0);
  });
});

it('ignores an answer to a page that was closed meanwhile', async () => {
  const { world, a, b } = await twoPeople();
  await a.start();
  const [letter] = world.letters.splice(0);
  const old = await world.serve(a, letter.request);
  change(b, { x: 900 });
  await talk(world, b);
  await a.reload();
  await talk(world, a);
  const { since } = a.vault.content.slice.board;
  letter.answer!({ ok: true, data: { ...old, elements: [shape('s1', { x: 10, version: 1, nonce: 5 })] } });
  await turn();
  expect(box(a).x).toBe(900);
  expect(a.vault.content.slice.els.get('s1')).toMatchObject({ x: 900 });
  expect(a.vault.content.slice.board.since).toBe(since);
});

it('does not move an element that somebody is holding', async () => {
  const { world, a, b } = await twoPeople();
  const [open] = a.tabs;
  open.held.add('s1');
  change(b, { x: 900 });
  await talk(world, b);
  await talk(world, a);
  expect(box(a).x).toBe(10);
  // The drag goes on, and only the drag is a change of this person.
  change(a, { y: 300 });
  expect(box(a)).toMatchObject({ x: 10, y: 300 });
  await open.tab.commit();
  open.held.clear();
  await open.tab.release();
  expect(box(a)).toMatchObject({ x: 900, y: 300 });
  await talk(world, a);
  await talk(world, b);
  expect(box(b)).toMatchObject({ x: 900, y: 300 });
});

it('stores the rest when one element is damaged, and says how many are not stored', async () => {
  const { world, a, b } = await twoPeople();
  const { editor, tab } = a.tabs[0];
  editor.getState().put([shape('good'), shape('bad', { kind: 'nonsense' as ShapeEl['kind'] })]);
  await tab.commit();
  const first = a.link.round(true);
  await turn();
  await world.deliver(0, 'ok');
  expect(await first).toMatchObject({ kind: 'done', more: false, refused: { invalid: 1, limit: 0 } });
  // It is not sent again and again.
  expect(await a.link.round(false)).toMatchObject({ kind: 'idle', refused: { invalid: 1, limit: 0 } });
  await talk(world, b);
  expect(Object.keys(b.tabs[0].editor.getState().base).sort()).toEqual(['good', 's1']);
  editor.getState().patch(['bad'], { kind: 'round' } as Partial<El>);
  await talk(world, a);
  await talk(world, b);
  expect(b.tabs[0].editor.getState().base.bad).toMatchObject({ kind: 'round' });
  expect(await unsent(a)).toBe(0);
});

/* ------------------------------------------------ against a server made of paper */

const ANSWER: SyncResponse = { rev: 1, elements: [], title: 'لوحة', settings: SETTINGS, role: 'owner', shareMode: 'off', peers: [] };
type Reply = Awaited<ReturnType<Send>>;

function board(els: El[], change: Partial<StoredBoard> = {}) {
  const vault = MemoryVault.of(storedBoard('b', 'dev', change));
  void vault.update('all', (s) => {
    for (const el of els) {
      s.setPending(el.id, { base: null, sent: null, refused: null });
      s.setEl(el);
    }
  });
  return vault;
}

async function finish(link: Link) {
  for (let i = 0; i < 40; i++) {
    const round = await link.round(false);
    if (round.kind === 'idle' || (round.kind === 'done' && !round.more) || (round.kind === 'refused' && !round.again)) return round;
  }
  throw new Error('never finished');
}

const takeAll = (request: SyncRequest): Reply => ({
  ok: true, data: { ...ANSWER, accepted: { elements: request.elements?.map(({ el }) => el.id) ?? [] } },
});

describe('a deletion without its content, as viewers get it', () => {
  // The answer to a poll that also says: this link only shows the board from now on.
  const answer = { rev: 9, elements: [{ id: 's1', type: 'shape', z: 'a0', version: 2, nonce: 5, updated: 2, deleted: true }],
    title: 'لوحة', settings: SETTINGS, role: 'view', shareMode: 'view', peers: [] } as unknown as SyncResponse;
  const receive = (local: El, base: El | null) => {
    const pending = new Map(base ? [['s1', { base, sent: null, refused: null }]] : []);
    const slice = new Slice(storedBoard('case', 'c', { title: 'لوحة' }), new Map([['s1', local]]), pending);
    settle(slice, null, answer);
    return slice.els.get('s1')!;
  };
  const known = shape('s1');

  it('removes the element and keeps it whole on the device', () => {
    expect(receive(known, null)).toEqual({ ...known, version: 2, nonce: 5, updated: 2, deleted: true });
  });

  it('does not tear holes into an element that was changed here meanwhile', () => {
    const changed = shape('s1', { x: 77, version: 2, nonce: 8 });
    expect(receive(changed, known)).toMatchObject({ ...changed, version: 3, nonce: expect.any(Number), deleted: false });
  });
});

describe('large boards', () => {
  const many = Array.from({ length: 1200 }, (_, i) => shape(`e${i}`));

  it('are sent in several pushes', async () => {
    const sizes: number[] = [];
    const vault = board(many);
    await finish(new Link(vault, async (request) => (sizes.push(request.elements?.length ?? 0), takeAll(request))));
    expect(sizes).toEqual([500, 500, 200]);
    expect(vault.content.slice.board.unsent).toBe(0);
  });

  it('are sent in smaller ones when the server finds them too large', async () => {
    const vault = board(many);
    const sizes: number[] = [];
    const link = new Link(vault, async (request) => {
      const size = request.elements?.length ?? 0;
      sizes.push(size);
      return size > 130 ? { ok: false, status: 413, code: 'too_large' } : takeAll(request);
    });
    await finish(link);
    expect(sizes.slice(0, 3)).toEqual([500, 250, 125]);
    expect(vault.content.slice.board.unsent).toBe(0);
  });

  it.each([
    ['our server', 'too_large'],
    ['the hosting, which knows no code of ours', null],
  ] as const)('go up without the one element that is too much even alone for %s', async (_who, code) => {
    // Not a real table: only its size counts here.
    const huge = shape('huge', { body: { ar: 'ن'.repeat(3_000_000), en: '' } });
    for (const els of [[huge, shape('box')], [shape('box'), huge]]) {
      const vault = board(els);
      let asked = 0;
      const link = new Link(vault, async (request) => {
        asked++;
        return JSON.stringify(request).length > 2_000_000 ? { ok: false, status: 413, code } : takeAll(request);
      });
      // Counted, so that the bar says it is on this device only.
      expect(await finish(link)).toMatchObject({ refused: { invalid: 1, limit: 0 } });
      expect(asked).toBe(2);
      expect(vault.content.slice.board.unsent).toBe(1);
      expect([...vault.content.slice.pending.keys()]).toEqual(['huge']);
      // It is not offered again until somebody changes it.
      await finish(link);
      expect(asked).toBe(2);
    }
  });

  it('try elements again that did not fit, once something was deleted', async () => {
    let room = false;
    const vault = board([shape('old')]);
    const link = new Link(vault, async (request) => {
      const ids: string[] = request.elements?.map(({ el }) => el.id) ?? [];
      if (request.elements?.some(({ el }) => el.deleted)) room = true;
      const refused: string[] = room ? [] : ids.filter((id) => id === 'extra');
      return {
        ok: true,
        data: { ...ANSWER, accepted: { elements: ids.filter((id) => !refused.includes(id)) }, rejected: refused.map((id) => ({ id, code: 'limit' })) },
      };
    });
    await finish(link);
    const put = (el: El, base: El | null) => vault.update('all', (s) => (s.setPending(el.id, { base, sent: null, refused: null }), s.setEl(el)));
    await put(shape('extra'), null);
    expect(await finish(link)).toMatchObject({ refused: { limit: 1 } });
    await put(shape('old', { deleted: true, version: 2 }), shape('old'));
    expect(await finish(link)).toMatchObject({ refused: { limit: 0 } });
    expect(vault.content.slice.board.unsent).toBe(0);
  });
});

it('sends what was held back as soon as the link allows writing again', async () => {
  const vault = board([shape('mine')], { role: 'view', since: 1 });
  const pushed: number[] = [];
  const link = new Link(vault, async (request) => {
    pushed.push(request.elements?.length ?? 0);
    const reply = takeAll(request);
    return reply.ok ? { ok: true, data: { ...reply.data, role: 'edit' } } : reply;
  });
  expect(await link.round(true)).toMatchObject({ kind: 'done', more: true });
  expect(await link.round(false)).toMatchObject({ kind: 'done', more: false });
  expect(pushed).toEqual([0, 1]);
});

it('gives up when somebody else takes the turn again and again', async () => {
  vi.useFakeTimers();
  try {
    const vault = board([]);
    const link = new Link(vault, async (request) => {
      await vault.update([], (s) => s.setBoard({ link: 'somebody else' }));
      return takeAll(request);
    });
    const started = Date.now();
    const all = (async () => {
      for (let n = 1; ; n++) {
        const round = await link.round(true);
        if (round.kind !== 'done') return { n, round };
      }
    })();
    await vi.runAllTimersAsync();
    // The same as a server that does not answer, so nobody takes it for a lost board.
    expect(await all).toMatchObject({ n: 6, round: { kind: 'refused', refusal: { status: 503 }, again: false } });
    expect(Date.now() - started).toBeGreaterThan(20_000);
  } finally {
    vi.useRealTimers();
  }
});

it('drops what a server that starts over no longer knows, but nothing unsent', async () => {
  const vault = board([shape('mine')], { since: 40 });
  await vault.update('all', (s) => (s.setEl(shape('stale')), s.setEl(shape('kept'))));
  const pages: SyncResponse[] = [
    { ...ANSWER, reset: true, more: true, after: 'kept', rev: 50, elements: [shape('kept', { x: 1, version: 3 })], accepted: { elements: [] } },
    { ...ANSWER, rev: 50, elements: [shape('new')] },
  ];
  const asked: SyncRequest[] = [];
  const link = new Link(vault, async (request) => {
    asked.push(request);
    return { ok: true, data: pages.shift() ?? { ...ANSWER, rev: 50, accepted: { elements: request.elements?.map(({ el }) => el.id) ?? [] } } };
  });
  await finish(link);
  expect(asked[1]).toMatchObject({ since: 50, after: 'kept' });
  expect([...vault.content.slice.els.keys()].sort()).toEqual(['kept', 'mine', 'new']);
  expect(vault.content.slice.board).toMatchObject({ since: 50, count: 3, unsent: 0 });
});
