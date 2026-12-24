import { afterEach, describe, expect, it, vi } from 'vitest';
import { request } from '@/sync/api';
import { nextPoll, pushDelay, retryDelay, type Moment, type Unsent } from '@/sync/pace';
import { saveStatus, troubleOf, type NetState } from '@/sync/status';
import { thumbBox } from '@/export/thumb';

const SECOND = 1000;
const MINUTE = 60 * SECOND;

describe('how often the server is asked', () => {
  const now = 1_800_000_000_000;
  const poll = (change: Partial<Moment>) =>
    nextPoll({ now, role: 'edit', shareMode: 'edit', assisted: false, helped: false, others: 0, pointing: false, heard: 0, local: now, awake: now, ...change });

  it('is never for a private board, which nobody else can change', () => {
    expect(poll({ role: 'owner', shareMode: 'off' })).toBeNull();
  });

  it('is for a private board only while an AI app is connected to the account', () => {
    const alone = { role: 'owner', shareMode: 'off', assisted: true } as const;
    expect(poll(alone)).toBe(8 * SECOND);
    expect(poll({ ...alone, heard: now, others: 1 })).toBe(1.5 * SECOND);
    const quiet = { ...alone, local: 0, awake: now - 5 * MINUTE };
    expect(poll(quiet)).toBeNull();
    // It may be about to turn the next slide of somebody who talks.
    expect(poll({ ...quiet, helped: true, others: 1 })).toBe(8 * SECOND);
    expect(poll({ ...quiet, helped: true, others: 1, awake: now - 16 * MINUTE })).toBeNull();
  });

  it('follows how lively the board is', () => {
    expect(poll({ heard: now - SECOND })).toBe(1.5 * SECOND);
    expect(poll({ heard: now - 20 * SECOND })).toBe(5 * SECOND);
    expect(poll({ heard: now - 10 * MINUTE })).toBe(8 * SECOND);
    expect(poll({ heard: now - 10 * MINUTE, others: 1, pointing: true })).toBe(1.5 * SECOND);
    expect(poll({ heard: now - 10 * MINUTE, pointing: true })).toBe(8 * SECOND);
  });

  it('gets rarer for everybody in a crowd, but not in a small group', () => {
    const lively = (others: number) => poll({ others, heard: now, pointing: true });
    expect(lively(5)).toBe(1.5 * SECOND);
    expect(lively(11)).toBe(3 * SECOND);
    expect(lively(29)).toBe(7.5 * SECOND);
    expect(lively(49)).toBe(8 * SECOND);
  });

  it('stops when everybody is away', () => {
    const away = now - 5 * MINUTE;
    expect(poll({ local: away, awake: away, heard: away })).toBeNull();
    expect(poll({ local: away, awake: away, heard: now - MINUTE })).toBe(8 * SECOND);
    expect(poll({ role: 'view', awake: away })).toBe(15 * SECOND);
    expect(poll({ role: 'view', awake: now - 11 * MINUTE })).toBeNull();
  });
});

describe('when changes are sent', () => {
  const first = 1_800_000_000_000;
  const delay = (after: number, change: Partial<Unsent> = {}) => pushDelay({ now: first + after, first, shareMode: 'edit', others: 1, ...change });

  it('is shortly after the last one, but not only at the end of a long drawing', () => {
    expect(delay(0)).toBe(800);
    expect(delay(2500)).toBe(500);
    expect(delay(4000)).toBe(0);
  });

  it('can wait on a private board, because this device has them already', () => {
    expect(delay(0, { shareMode: 'off', others: 0 })).toBe(8 * SECOND);
    expect(delay(15 * SECOND, { shareMode: 'off', others: 0 })).toBe(5 * SECOND);
    expect(delay(25 * SECOND, { shareMode: 'off', others: 0 })).toBe(0);
  });

  it('is rarer in a crowd, where nobody asks more often either', () => {
    expect(delay(0, { others: 29 })).toBe(4 * SECOND);
    expect(delay(5 * SECOND, { others: 29 })).toBe(3 * SECOND);
  });
});

describe('how long a request may take', () => {
  afterEach(() => vi.restoreAllMocks());
  const limitFor = async (o: Parameters<typeof request>[2]) => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response());
    const limit = vi.spyOn(AbortSignal, 'timeout');
    await request('POST', 'http://localhost/api', o);
    return limit.mock.calls.at(-1)![0];
  };

  it('grows with what has to go up, so that a slow line gets a large push through', async () => {
    expect(await limitFor({})).toBe(30 * SECOND);
    expect(await limitFor({ body: 'ab' })).toBe(31 * SECOND);
    // One push of the largest size at 200 kbit/s needs 40 seconds, in Arabic up to 80.
    expect(await limitFor({ body: 'ع'.repeat(990_000) })).toBeGreaterThan(80 * SECOND);
    expect(await limitFor({ bytes: new Uint8Array(1_000_000) })).toBe(130 * SECOND);
    expect(await limitFor({ bytes: new Blob(['x'.repeat(50_000)]) })).toBe(35 * SECOND);
  });
});

it('tries again more and more rarely, at the latest after a good minute', () => {
  expect([1, 2, 3, 10].map((n) => retryDelay(n, 0.5))).toEqual([2, 4, 8, 60].map((s) => s * SECOND));
  expect(retryDelay(1, 0)).toBeLessThan(retryDelay(1, 1));
});

describe('what the person is told about saving', () => {
  const net = (change: Partial<NetState> = {}): NetState => ({
    reach: 'ok', stop: null, unsent: false, refused: { invalid: 0, limit: 0 }, role: 'owner', shareMode: 'off', assisted: false, peers: [], ...change,
  });

  it('is one quiet word while all is well', () => {
    expect(saveStatus(net(), 'ok', true)).toBe('saved');
    expect(saveStatus(net({ unsent: true }), 'ok', true)).toBe('saving');
    expect(saveStatus(net({ unsent: true, reach: 'offline' }), 'ok', true)).toBe('offline');
    expect(saveStatus(net({ unsent: true }), 'ok', false)).toBe('local');
    expect(troubleOf(net({ unsent: true, reach: 'offline' }), 'ok', true)).toBeNull();
  });

  it('is only alarming when work exists nowhere else', () => {
    expect(troubleOf(net(), 'lost', true)).toEqual({ kind: 'storage', alone: false });
    expect(saveStatus(net(), 'lost', true)).toBe('saved');
    expect(troubleOf(net({ unsent: true }), 'lost', true)).toEqual({ kind: 'storage', alone: true });
    expect(saveStatus(net({ unsent: true }), 'lost', true)).toBe('error');
    expect(saveStatus(net(), 'lost', false)).toBe('error');
  });

  it('names what stopped it', () => {
    expect(troubleOf(net({ stop: 'signed_out', unsent: true }), 'ok', true)).toEqual({ kind: 'signed_out' });
    expect(troubleOf(net({ refused: { invalid: 1, limit: 3 } }), 'ok', true)).toEqual({ kind: 'full', count: 3 });
    expect(troubleOf(net({ refused: { invalid: 1, limit: 0 } }), 'ok', true)).toEqual({ kind: 'invalid', count: 1 });
    // Too many requests for the moment: it waits and goes on by itself.
    expect(saveStatus(net({ reach: 'busy', unsent: true }), 'ok', true)).toBe('saving');
  });

  it('does not bother readers, except when the board is gone', () => {
    expect(troubleOf(net({ role: 'view', reach: 'server' }), 'lost', true)).toBeNull();
    expect(troubleOf(net({ role: 'view', stop: 'gone' }), 'ok', true)).toEqual({ kind: 'gone' });
    expect(troubleOf(net({ role: 'view', stop: 'read_only', unsent: true }), 'ok', true)).toEqual({ kind: 'read_only' });
  });
});

describe('the part of a board its picture shows', () => {
  const RATIO = 1200 / 630;
  const inside = (box: ReturnType<typeof thumbBox>, c: ReturnType<typeof thumbBox>) =>
    box.x <= c.x + 0.01 && box.y <= c.y + 0.01 && box.x + box.w >= c.x + c.w - 0.01 && box.y + box.h >= c.y + c.h - 0.01;

  it('has the shape of a link preview', () => {
    for (const [w, h] of [[10, 10], [3000, 900], [400, 9000], [9000, 300]]) {
      const box = thumbBox({ x: -50, y: 70, w, h }, 'ar');
      expect(box.w / box.h).toBeCloseTo(RATIO, 1);
    }
  });

  it('holds everything of an ordinary board, in the middle', () => {
    const content = { x: -900, y: 100, w: 1600, h: 1000 };
    const box = thumbBox(content, 'ar');
    expect(inside(box, content)).toBe(true);
    expect(box.x + box.w / 2).toBeCloseTo(content.x + content.w / 2);
  });

  it('does not blow up a single small shape', () => {
    expect(thumbBox({ x: 0, y: 0, w: 60, h: 40 }, 'ar').w).toBeGreaterThanOrEqual(640);
  });

  it('shows the beginning of a very long one', () => {
    const strip = { x: 0, y: 0, w: 20_000, h: 800 };
    const ar = thumbBox(strip, 'ar');
    expect(ar.x + ar.w).toBeCloseTo(20_000);
    expect(thumbBox(strip, 'en').x).toBe(0);
    const column = { x: 0, y: 40, w: 900, h: 20_000 };
    expect(thumbBox(column, 'ar').y).toBe(40);
    expect(thumbBox(column, 'ar').w).toBeGreaterThan(900);
  });
});
