import { vi } from 'vitest';
import type { FileData } from '@/engine/types';
import { SITE, type Visitor } from './server-kit';

/**
 * A browser for the code in src/sync: its database, its other globals, and a
 * network that is slow and leads to the real route handlers. A test file uses
 * it with vi.mock('idb', async () => (await import('./sync-device')).idb), and
 * in the same way signedIn for '@/lib/auth-client'.
 */

/* ----------------------------------------------------------------- database */

type Key = string | Key[];

/** The order of IndexedDB: a list comes after every text. */
function compare(a: Key, b: Key): number {
  if (typeof a === 'string' && typeof b === 'string') return a < b ? -1 : Number(a > b);
  if (typeof a === 'string') return -1;
  if (typeof b === 'string') return 1;
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    const order = compare(a[i], b[i]);
    if (order) return order;
  }
  return a.length - b.length;
}

class KeyRange {
  private constructor(readonly from: Key, readonly to: Key) {}
  static bound = (from: Key, to: Key) => new KeyRange(from, to);
  has = (key: Key) => compare(this.from, key) <= 0 && compare(key, this.to) <= 0;
}

interface Store {
  keyPath?: string;
  rows: Map<string, { key: Key; value: unknown }>;
}
const stores = new Map<string, Store>();

export const device = {
  /** Every write fails, as on a full disk. */
  full: false,
  clear: () => stores.forEach((store) => store.rows.clear()),
};

/** Transactions run one after another, and end when nobody asks them for anything more. */
let last: Promise<void> = Promise.resolve();

function transaction(names: string | string[]) {
  const turn = last;
  const undo: (() => void)[] = [];
  let open = 0;
  let over = false;
  let finish!: () => void;
  let fail!: (error: unknown) => void;
  const done = new Promise<void>((resolve, reject) => [finish, fail] = [resolve, reject]);
  last = done.catch(() => undefined);
  const end = () => setImmediate(() => {
    if (open || over) return;
    over = true;
    finish();
  });
  void turn.then(end);

  const ask = async <T>(work: () => T): Promise<T> => {
    if (over) throw new DOMException('too late', 'TransactionInactiveError');
    open++;
    await turn;
    try {
      if (over) throw new DOMException('aborted', 'AbortError');
      return work();
    } catch (error) {
      over = true;
      undo.reverse().forEach((step) => step());
      fail(error);
      throw error;
    } finally {
      open--;
      end();
    }
  };
  const write = (rows: Store['rows'], name: string, row: { key: Key; value: unknown } | null) => {
    const old = rows.get(name);
    undo.push(() => void (old ? rows.set(name, old) : rows.delete(name)));
    if (row) rows.set(name, row);
    else rows.delete(name);
  };

  const objectStore = (name: string) => {
    const { rows, keyPath } = stores.get(name)!;
    const within = (range?: KeyRange) => [...rows.values()].filter(({ key }) => !range || range.has(key)).sort((a, b) => compare(a.key, b.key));
    return {
      get: (key: Key) => ask(() => structuredClone(rows.get(JSON.stringify(key))?.value)),
      getKey: (key: Key) => ask(() => rows.get(JSON.stringify(key))?.key),
      getAll: (range?: KeyRange) => ask(() => within(range).map(({ value }) => structuredClone(value))),
      getAllKeys: (range?: KeyRange) => ask(() => within(range).map(({ key }) => key)),
      put: (value: unknown, given?: Key) => {
        const copy = structuredClone(value);
        return ask(() => {
          if (device.full) throw new DOMException('full', 'QuotaExceededError');
          const key = keyPath ? ((copy as Record<string, unknown>)[keyPath] as Key) : given!;
          write(rows, JSON.stringify(key), { key, value: copy });
        });
      },
      delete: (which: Key | KeyRange) => ask(() => {
        const gone = which instanceof KeyRange ? within(which).map(({ key }) => key) : [which];
        for (const key of gone) write(rows, JSON.stringify(key), null);
      }),
    };
  };
  done.catch(() => undefined);
  return { objectStore, done, store: typeof names === 'string' ? objectStore(names) : undefined };
}

type Method = 'get' | 'getAll' | 'getAllKeys' | 'put' | 'delete';
const single = (method: Method) => (name: string, ...rest: never[]) => {
  const { store, done } = transaction(name);
  return (store![method] as (...args: never[]) => Promise<unknown>)(...rest).then((result) => done.then(() => result));
};

export const idb = {
  async openDB(_name: string, _version: number, { upgrade }: { upgrade(db: unknown, from: number): void }) {
    const createObjectStore = (name: string, o: { keyPath?: string } = {}) => void stores.set(name, { ...o, rows: new Map() });
    if (!stores.size) upgrade({ createObjectStore }, 0);
    return { transaction, get: single('get'), getAll: single('getAll'), getAllKeys: single('getAllKeys'), put: single('put'), delete: single('delete') };
  },
};

/* ------------------------------------------------------- network and globals */

export class Network {
  /** Time until an answer arrives. */
  delay = 0;
  /** What was asked for, like "GET /api/drawings/x". */
  readonly asked: string[] = [];
  /** Decides about a request instead of the server: a status, or 0 for no answer at all. */
  refuse: (request: string, body: string) => { status: number; error?: string } | undefined = () => undefined;
  /** Runs when the server has answered and the answer is still on its way. */
  onTheWay: (request: string) => Promise<void> | void = () => undefined;

  constructor(public visitor: Visitor) {}

  count = (part: string) => this.asked.filter((request) => request.includes(part)).length;

  fetch = async (input: string | URL | Request, init: RequestInit = {}): Promise<Response> => {
    const { pathname, search } = new URL(input instanceof Request ? input.url : input, SITE);
    const request = `${init.method ?? 'GET'} ${pathname}${search}`;
    const { signal, body } = init;
    this.asked.push(request);
    signal?.throwIfAborted();
    const aborted = new Promise<never>((_, reject) => signal?.addEventListener('abort', () => reject(signal.reason as Error)));
    aborted.catch(() => undefined);
    const answer = async () => {
      const no = this.refuse(request, typeof body === 'string' ? body : '');
      const bytes = typeof body === 'string' ? new TextEncoder().encode(body) : (body as Uint8Array | undefined);
      const res = no ? null : await this.visitor.raw(init.method ?? 'GET', `${pathname}${search}`, bytes, Object.fromEntries(new Headers(init.headers)));
      await this.onTheWay(request);
      await new Promise((resolve) => setTimeout(resolve, this.delay));
      if (no && !no.status) throw new TypeError('no connection');
      return res ?? new Response(JSON.stringify({ error: no!.error }), { status: no!.status });
    };
    return Promise.race([answer(), aborted]);
  };
}

/** The real client takes hold of fetch before a test can replace it. */
export const signedIn = {
  authClient: {
    async getSession() {
      try {
        return { data: (await (await fetch('/api/auth/get-session')).json()) as unknown, error: null };
      } catch (error) {
        return { data: null, error };
      }
    },
    $store: { listen: () => undefined },
  },
};

/** Puts the globals of a page in place. */
export function openBrowser(visitor: Visitor): Network {
  const network = new Network(visitor);
  const memory = new Map<string, string>();
  vi.stubGlobal('IDBKeyRange', KeyRange);
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => memory.get(key) ?? null,
    setItem: (key: string, value: string) => void memory.set(key, value),
    removeItem: (key: string) => void memory.delete(key),
  });
  vi.stubGlobal('document', Object.assign(new EventTarget(), { hidden: false }));
  vi.stubGlobal('location', new URL(SITE));
  vi.stubGlobal('window', Object.assign(new EventTarget(), { location: new URL(SITE) }));
  vi.stubGlobal('createImageBitmap', async () => ({ width: 1, height: 1 }));
  vi.stubGlobal('fetch', network.fetch);
  return network;
}

/** A picture the server accepts, different for every number. */
export function picture(n: number): FileData {
  const png = Buffer.concat([Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex'), Buffer.from(`picture ${n}`.padEnd(40))]);
  return { id: n.toString(16).padStart(64, '0'), mime: 'image/png', w: 1, h: 1, dataUrl: `data:image/png;base64,${png.toString('base64')}` };
}
