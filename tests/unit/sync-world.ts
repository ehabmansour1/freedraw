import { sql } from 'drizzle-orm';
import { createEditor, type Editor } from '@/editor/store';
import type { ShapeEl, TableEl, TimelineEl } from '@/engine/types';
import type { Caller } from '@/server/access';
import { getDb } from '@/server/db';
import { drawing } from '@/server/schema';
import { syncBoard } from '@/server/sync';
import { syncSchema } from '@/server/validate';
import type { Reply } from '@/sync/api';
import { Link } from '@/sync/link';
import type { StoredBoard } from '@/sync/slice';
import { Tab, type Changed } from '@/sync/tab';
import type { SyncRequest, SyncResponse } from '@/sync/types';
import { MemoryVault } from '@/sync/vault';
import { freshDatabase, SETTINGS, shape } from './server-kit';

/**
 * A small world for the simulation: devices with one or two tabs, a network
 * that loses, repeats and delays messages, and the real server functions.
 */

export const OWNER = 'owner';
export const LINK = 't'.repeat(32);

/** A database with one account. */
export async function prepareServer(): Promise<() => Promise<void>> {
  const cleanUp = await freshDatabase();
  const db = await getDb();
  // Nothing here has to survive a power cut.
  await db.run(sql`pragma synchronous = off`);
  await db.run(sql`insert into user (id, name, email, email_verified, created_at, updated_at) values (${OWNER}, 'م', 'a@example.com', 0, 0, 0)`);
  return cleanUp;
}

/** A board that everybody with LINK + id may edit. */
export async function newBoard(id: string) {
  const db = await getDb();
  const now = Date.now();
  await db.insert(drawing).values({
    id, ownerId: OWNER, title: 'لوحة', titleKey: '', settings: SETTINGS, shareMode: 'edit', shareToken: `${LINK}${id}`,
    createdAt: now, updatedAt: now, snapshotAt: now,
  });
}

export type Random = () => number;
/** mulberry32: the same seed gives the same run. */
export const random = (seed: number): Random => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
};
export const pick = <T>(r: Random, list: readonly T[]): T => list[Math.floor(r() * list.length)];

export const storedBoard = (id: string, client: string, change: Partial<StoredBoard> = {}): StoredBoard => ({
  key: `${client}/${id}`, scope: client, id, v: 1, title: 'لوحة', settings: SETTINGS, titleBase: null, settingsBase: null,
  client, since: 0, link: '', sending: null, remote: true, role: 'edit', count: 0, unsent: 0, createdAt: 0, updatedAt: 0,
  starred: false, trashedAt: null, shareMode: 'edit', shareToken: null, thumbRev: 0, listed: null, todo: {}, claim: null,
  ...change,
});

/** Remembers what every value replaced, to judge the result afterwards. */
export class Ledger {
  private made = 1000;
  /** Values somebody has replaced while seeing them. */
  private readonly replaced = new Set<string>();
  /** Every value ever written, by field. */
  private readonly written = new Map<string, Set<string>>();

  /** A value nobody has used, for a field that shows `seen` right now. */
  next(field: string, seen: string): number {
    const value = ++this.made;
    this.replaced.add(`${field}=${seen}`);
    this.written.set(field, (this.written.get(field) ?? new Set()).add(String(value)));
    return value;
  }

  /** The value that won must be one that nobody replaced knowingly. */
  verdict(field: string, value: string): string | null {
    const written = this.written.get(field);
    if (this.replaced.has(`${field}=${value}`)) return `${field}: ${value} came back after it was replaced`;
    if (written && !written.has(value)) return `${field}: nobody wrote ${value}`;
    return null;
  }
}

interface Letter {
  request: SyncRequest;
  answer: ((reply: Reply<SyncResponse>) => void) | null;
}

export interface OpenTab {
  editor: Editor;
  tab: Tab;
  held: Set<string>;
  /** What the other tabs of this device said and nobody has looked at. */
  news: Changed[];
}

export class Device {
  readonly vault: MemoryVault;
  link: Link;
  readonly tabs: OpenTab[] = [];
  round: Promise<void> | null = null;

  constructor(
    readonly name: string,
    private readonly id: string,
    readonly who: Caller,
    private readonly world: World,
  ) {
    this.vault = MemoryVault.of(storedBoard(id, name));
    this.link = this.connect();
  }

  private connect() {
    return new Link(this.vault, (request) => new Promise((answer) => this.world.letters.push({ from: this, request, answer })));
  }

  async open() {
    const rows = await this.vault.update('all', (s) => ({ els: [...s.els.values()], ...s.board }));
    const { els: elements, title, settings } = rows!;
    const editor = createEditor({ format: 'freedraw', v: 1, elements, title, settings, files: {} });
    const held = new Set<string>();
    this.tabs.push({ editor, held, tab: new Tab(editor, this.vault, (id) => held.has(id)), news: [] });
  }

  /**
   * The page is reloaded: what was in memory only is gone, an answer on its way
   * finds nobody. `farewell`: the browser let it send what was prepared.
   */
  async reload(farewell = false) {
    if (farewell) this.link.farewell();
    for (const { tab } of this.tabs) await tab.commit();
    this.tabs.length = 0;
    this.round = null;
    this.link = this.connect();
    await this.open();
  }

  async commit(from: OpenTab) {
    const changed = await from.tab.commit();
    if (changed) this.tell(changed, from);
  }

  private tell(changed: Changed, from?: OpenTab) {
    for (const other of this.tabs) if (other !== from) other.news.push(changed);
  }

  async start() {
    if (this.round) return;
    const { link } = this;
    this.round = link.round(true).then((result) => {
      if (this.link !== link) return;
      this.round = null;
      if (result.kind === 'done') this.tell(result.changed);
    });
    await turn();
  }
}

export const turn = () => new Promise<void>((resolve) => setImmediate(resolve));

export class World {
  readonly letters: (Letter & { from: Device })[] = [];

  constructor(readonly id: string) {}

  /** The letter reaches the server. `fate` is what the network does with it. */
  async deliver(index: number, fate: 'ok' | 'lost' | 'no answer' | 'twice') {
    const [letter] = this.letters.splice(index, 1);
    const { from, request, answer } = letter;
    // The real thing sends JSON too, and nobody can change it afterwards.
    if (fate === 'twice') this.letters.push({ from, request: structuredClone(request), answer: null });
    const reply = fate === 'lost' ? null : await this.serve(from, request);
    answer?.(reply && fate !== 'no answer' ? { ok: true, data: reply } : { ok: false, status: 0, code: null });
    await turn();
  }

  async serve(from: Device, request: SyncRequest): Promise<SyncResponse> {
    const input = syncSchema.parse(JSON.parse(JSON.stringify(request)));
    return JSON.parse(await syncBoard(this.id, from.who, input)) as SyncResponse;
  }
}

/* ------------------------------------------------------------ what people do */

const words = (ar: string) => ({ ar, en: '' });

/** Fields that only change through the ledger, so that each value can be traced. */
export const LEAVES: { name: string; get(el: ShapeEl): string; set(el: ShapeEl, value: number): Partial<ShapeEl> }[] = [
  { name: 'title.ar', get: (el) => el.title.ar, set: (el, n) => ({ title: { ...el.title, ar: String(n) } }) },
  { name: 'title.en', get: (el) => el.title.en, set: (el, n) => ({ title: { ...el.title, en: String(n) } }) },
  { name: 'body.ar', get: (el) => el.body.ar, set: (el, n) => ({ body: { ...el.body, ar: String(n) } }) },
  { name: 'x', get: (el) => String(el.x), set: (_, x) => ({ x }) },
  { name: 'y', get: (el) => String(el.y), set: (_, y) => ({ y }) },
  { name: 'h', get: (el) => String(el.h), set: (_, h) => ({ h }) },
];

export const newShape = (id: string): ShapeEl => shape(id);

const plain = (id: string) => {
  const { x, y, w, h, angle, seed, groups, frame, locked, link, z, version, nonce, updated, deleted } = shape(id);
  const { stroke, fill, fillStyle, strokeWidth, strokeStyle, roughness, opacity } = shape(id);
  return {
    id, x, y, w, h, angle, seed, groups, frame, locked, link, z, version, nonce, updated, deleted,
    stroke, fill, fillStyle, strokeWidth, strokeStyle, roughness, opacity,
  };
};

export const newTable = (id: string): TableEl => ({
  ...plain(id), type: 'table', w: 200, h: 80, cols: [100, 100], rows: [40, 40], header: true, font: 'sans', fontSize: 16,
  cells: [[words('أ'), words('ب')], [words('ج'), words('د')]],
});

export const newTimeline = (id: string): TimelineEl => ({
  ...plain(id), type: 'timeline', title: words(''), items: [{ id: 'first', title: words('بداية'), body: words(''), status: 'progress' }],
});
