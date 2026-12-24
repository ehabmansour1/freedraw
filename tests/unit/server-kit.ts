import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DocSettings, El, ShapeEl } from '@/engine/types';
import { closeDb, getDb } from '@/server/db';
import { runMigrations } from '@/server/migrate';
import type { Copy, Push, SyncRequest, SyncResponse } from '@/sync/types';

/** Calls the real route handlers against a database file of their own. */

type Handler = (req: Request, context: { params: Promise<never> }) => Promise<Response>;
type Module = Partial<Record<string, Handler>>;

const ROUTES: Record<string, () => Promise<unknown>> = {
  '/api/auth/[...all]': () => import('@/app/api/auth/[...all]/route'),
  '/api/config': () => import('@/app/api/config/route'),
  '/api/drawings': () => import('@/app/api/drawings/route'),
  '/api/drawings/[id]': () => import('@/app/api/drawings/[id]/route'),
  '/api/drawings/[id]/sync': () => import('@/app/api/drawings/[id]/sync/route'),
  '/api/drawings/[id]/files/[fid]': () => import('@/app/api/drawings/[id]/files/[fid]/route'),
  '/api/drawings/[id]/thumb': () => import('@/app/api/drawings/[id]/thumb/route'),
  '/api/drawings/[id]/versions': () => import('@/app/api/drawings/[id]/versions/route'),
  '/api/drawings/[id]/versions/[vid]': () => import('@/app/api/drawings/[id]/versions/[vid]/route'),
  '/api/drawings/[id]/share': () => import('@/app/api/drawings/[id]/share/route'),
  '/api/share/[token]': () => import('@/app/api/share/[token]/route'),
  '/api/share/[token]/image': () => import('@/app/api/share/[token]/image/route'),
  '/api/recovery': () => import('@/app/api/recovery/route'),
  '/api/recovery/use': () => import('@/app/api/recovery/use/route'),
  '/api/connections': () => import('@/app/api/connections/route'),
  '/api/connections/app': () => import('@/app/api/connections/app/route'),
  '/.well-known/[...path]': () => import('@/app/.well-known/[...path]/route'),
  '/mcp': () => import('@/app/mcp/route'),
  '/api/ticket/[ticket]': () => import('@/app/api/ticket/[ticket]/route'),
};

/** Matches an address against a route folder the way Next does, or returns null. */
function match(route: string, pathname: string): Record<string, string> | null {
  const names = route.split('/');
  const parts = pathname.split('/');
  const params: Record<string, string> = {};
  for (const [i, name] of names.entries()) {
    if (name.startsWith('[...')) return params;
    if (name.startsWith('[') && parts[i]) params[name.slice(1, -1)] = parts[i];
    else if (name !== parts[i]) return null;
  }
  return names.length === parts.length ? params : null;
}

export const SITE = 'http://localhost:3100';

/** Creates and migrates a fresh database; the returned function removes it. */
export async function freshDatabase(): Promise<() => Promise<void>> {
  const dir = mkdtempSync(join(tmpdir(), 'freedraw-test-'));
  process.env.FREEDRAW_DB = `file:${join(dir, 'test.db').replace(/\\/g, '/')}`;
  await runMigrations();
  return async () => {
    await closeDb();
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      // Windows holds on to the file until this process ends; it is in the temp folder.
    }
  };
}

export interface Answer<T> {
  status: number;
  data: T;
  headers: Headers;
}

type EasySync = Partial<Omit<SyncRequest, 'elements'>> & {
  /** Pushed on top of the last copy this visitor received. */
  elements?: El[];
  /** Pushed with a base of the test's choice. */
  pushes?: Push[];
};

const copyOf = ({ version, nonce }: Copy): Copy => ({ version, nonce });

/** One browser: keeps its cookies, and may hold a share token instead of an account. */
export class Visitor {
  readonly cookies = new Map<string, string>();
  /** Last copy of each element the server is known to have, like the outbox of the real client. */
  private readonly copies = new Map<string, Copy>();

  constructor(readonly token?: string) {}

  async raw(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Response> {
    const { pathname } = new URL(path, SITE);
    for (const [route, load] of Object.entries(ROUTES)) {
      const params = match(route, pathname);
      if (!params) continue;
      const handler = ((await load()) as Module)[method];
      if (!handler) return new Response(null, { status: 405 });
      const req = new Request(new URL(path, SITE), {
        method,
        body: body === undefined ? undefined : body instanceof Uint8Array ? new Uint8Array(body) : JSON.stringify(body),
        headers: {
          origin: SITE,
          host: 'localhost:3100',
          ...(body !== undefined && { 'content-type': 'application/json' }),
          ...(this.cookies.size && { cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ') }),
          ...(this.token && { 'x-share-token': this.token }),
          ...headers,
        },
      });
      const res = await handler(req, { params: Promise.resolve(params as never) });
      for (const cookie of res.headers.getSetCookie()) {
        const [name, value] = cookie.split(';')[0].split(/=(.*)/);
        if (/max-age=0/i.test(cookie)) this.cookies.delete(name);
        else this.cookies.set(name, value);
      }
      return res;
    }
    throw new Error(`No route for ${path}`);
  }

  async call<T>(method: string, path: string, body?: unknown, headers?: Record<string, string>): Promise<Answer<T>> {
    const res = await this.raw(method, path, body, headers);
    return { status: res.status, data: (await res.json()) as T, headers: res.headers };
  }

  async sync(id: string, { elements, pushes, ...request }: EasySync) {
    const push = pushes ?? elements?.map((el) => ({ el, base: this.copies.get(`${id}/${el.id}`) ?? null }));
    const answer = await this.call<SyncResponse>('POST', `/api/drawings/${id}/sync`, {
      client: 'tab-a', since: 0, ...request, ...(push && { elements: push }),
    });
    const { elements: rows = [], conflicts = [], accepted } = answer.data;
    for (const { el } of push ?? []) if (accepted?.elements.includes(el.id)) this.copies.set(`${id}/${el.id}`, copyOf(el));
    for (const el of [...rows, ...conflicts]) this.copies.set(`${id}/${el.id}`, copyOf(el));
    return answer;
  }

  async board(title = 'لوحة', id = uniqueId()): Promise<string> {
    const { status } = await this.call('POST', '/api/drawings', { id, title, settings: SETTINGS });
    if (status !== 200) throw new Error(`Creating a board answered ${status}`);
    return id;
  }

  async share(id: string, mode: 'off' | 'view' | 'edit', rotate = false): Promise<string> {
    const { data } = await this.call<{ item: { shareToken: string } }>('POST', `/api/drawings/${id}/share`, { mode, rotate });
    return data.item.shareToken;
  }
}

export const PASSWORD = 'a-long-password';

export async function signUp(name: string, email = `${uniqueId()}@example.com`): Promise<Visitor & { email: string }> {
  const visitor = new Visitor();
  const { status } = await visitor.call('POST', '/api/auth/sign-up/email', { name, email, password: PASSWORD });
  if (status !== 200) throw new Error(`Sign-up answered ${status}`);
  return Object.assign(visitor, { email });
}

let made = 0;
export const uniqueId = () => `t${Date.now().toString(36)}${(made++).toString(36)}`;

export const SETTINGS: DocSettings = { baseLang: 'ar', paper: 'dots', statusNames: {} };

export function shape(id: string, change: Partial<ShapeEl> = {}): ShapeEl {
  return {
    id, type: 'shape', kind: 'rect', x: 10, y: 20.5, w: 200, h: 90, angle: 0, seed: 7,
    stroke: '#1e1e1e', fill: '#a5d8ff', fillStyle: 'hachure', strokeWidth: 1.8, strokeStyle: 'solid',
    roughness: 1, opacity: 100, groups: [], frame: null, locked: false, link: null, z: 'a0',
    version: 1, nonce: 100, updated: 1_700_000_000_000, deleted: false,
    title: { ar: 'مربّع', en: 'Box' }, body: { ar: '', en: '' }, font: 'hand', fontSize: 22, align: 'center',
    status: null, badge: null,
    ...change,
  };
}

const { stroke, fill, fillStyle, strokeWidth, strokeStyle, roughness, opacity } = shape('style');
const base = (id: string) => ({
  id, x: 0, y: 0, w: 100, h: 50, angle: 0, seed: 1, groups: ['g1'], frame: 'frame1', locked: false,
  link: 'https://example.com/a?b=1', z: 'a1', version: 1, nonce: 1, updated: 1, deleted: false,
  stroke, fill, fillStyle, strokeWidth, strokeStyle, roughness, opacity,
});
const words = (ar: string, en = '') => ({ ar, en });

/** One valid element of every type. */
export const EVERY_TYPE: El[] = [
  shape('shape1', { badge: { status: 'done', text: words('تم'), pos: 'te' }, status: 'ready' }),
  { ...base('note1'), type: 'note', title: words('فكرة'), body: words('نص'), tag: 'v1', font: 'pen', fontSize: 20, align: 'start', status: null },
  { ...base('text1'), type: 'text', text: words('عنوان'), font: 'naskh', fontSize: 40, align: 'end', autoWidth: true, underline: true },
  { ...base('pen1'), type: 'pen', mode: 'reed', pts: [0, 0, 0.5, 4.25, 9, 0.75] },
  {
    ...base('line1'), type: 'line', pts: [0, 0, 100, 50], kind: 'flow', routing: 'curve', bend: -12, startHead: 'none',
    endHead: 'arrow', start: { id: 'shape1', fx: 0.5, fy: 1 }, end: null, label: words('نعم', 'Yes'), labelAt: 0.5, fontSize: 18,
  },
  { ...base('frame1'), type: 'frame', frame: null, title: words('المرحلة الأولى') },
  { ...base('image1'), type: 'image', fileId: 'f'.repeat(64), alt: words('صورة') },
  { ...base('legend1'), type: 'legend' },
  {
    ...base('timeline1'), type: 'timeline', title: words('الخطة'),
    items: [{ id: 'm1', title: words('بداية'), body: words(''), status: 'progress' }],
  },
  {
    ...base('table1'), type: 'table', cells: [[words('أ'), words('ب')], [words('١'), words('٢')]], cols: [50, 50],
    rows: [25, 25], header: true, font: 'sans', fontSize: 16,
  },
];

/** Counts the requests a remote database would see: a batch is one, whatever it holds. */
export async function countRoundTrips(work: () => Promise<unknown>): Promise<number> {
  const { $client: client } = await getDb();
  const { batch, execute } = client;
  let trips = 0;
  client.batch = (...args) => (trips++, batch.apply(client, args));
  client.execute = ((...args: Parameters<typeof execute>) => (trips++, execute.apply(client, args))) as typeof execute;
  try {
    await work();
  } finally {
    client.batch = batch;
    client.execute = execute;
  }
  return trips;
}
