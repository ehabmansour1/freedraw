import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { getEl, type Editor } from '@/editor/store';
import type { El, TableEl, TimelineEl } from '@/engine/types';
import { getDb } from '@/server/db';
import { drawing, element } from '@/server/schema';
import { hasWork } from '@/sync/replica';
import {
  Device, LEAVES, Ledger, LINK, newBoard, newShape, newTable, newTimeline, OWNER, pick, prepareServer, random, World,
  type OpenTab, type Random,
} from './sync-world';

/*
 * Several people draw on one board over a bad network, close pages in the
 * middle of a request and come back after weeks. Whatever happens, everybody
 * ends up with the same board, and no work of one person alone is lost.
 */

const RUNS = 320;
const STEPS = 45;
const SECOND = 1000;
const MINUTE = 60 * SECOND;
const DAY = 24 * 60 * MINUTE;

let cleanUp: () => Promise<void>;
beforeAll(async () => {
  cleanUp = await prepareServer();
  vi.useFakeTimers({ toFake: ['Date'], now: 1_800_000_000_000 });
});
afterAll(async () => {
  vi.useRealTimers();
  await cleanUp();
});

const pass = (ms: number) => vi.setSystemTime(Date.now() + ms);

/* --------------------------------------------------------- what happens next */

/**
 * What can happen in a run. All of it at once must still end in the same board.
 * Two things take values away on purpose, so runs that look for lost ones leave
 * them out: undo, and the server forgetting a deletion after 30 days, when
 * somebody who was away for longer brings the element back as they knew it.
 */
interface Rules {
  undo: boolean;
  remove: boolean;
  weeks: boolean;
}
const rulesOf = (seed: number): Rules =>
  seed % 2 ? { undo: true, remove: true, weeks: true } : { undo: false, remove: seed % 4 === 0, weeks: seed % 4 === 2 };

/** Few, so that people get in each other's way all the time. */
const IDS = ['s1', 's2'];
const START = [...IDS.map(newShape), newTable('table'), newTimeline('plan')];

function draw(tab: OpenTab, r: Random, ledger: Ledger, rules: Rules) {
  const { editor } = tab;
  const s = editor.getState();
  const chance = r();
  if (chance < 0.55) {
    const id = pick(r, IDS);
    const el = getEl(s, id);
    if (el?.type === 'shape') {
      if (rules.remove && r() < 0.08) return s.remove([id]);
      const leaf = pick(r, LEAVES);
      s.patch([id], leaf.set(el, ledger.next(`${id}.${leaf.name}`, leaf.get(el))));
    }
  } else if (chance < 0.7) {
    drawTable(editor, r);
  } else if (chance < 0.8) {
    drawTimeline(editor, r);
  } else if (chance < 0.86) {
    s.setTitle(String(ledger.next('title', s.title)));
  } else if (chance < 0.9) {
    s.setSettings({ paper: pick(r, ['dots', 'grid', 'lines', 'plain']) });
  } else if (chance < 0.95) {
    // A drag begins or ends: news about this element has to wait.
    const id = pick(r, IDS);
    if (!tab.held.delete(id)) tab.held.add(id);
    else void tab.tab.release();
  } else {
    s.put([{ ...newShape(`n${Math.floor(r() * 1e6)}`) }]);
  }
}

function drawTable(editor: Editor, r: Random) {
  const s = editor.getState();
  const table = getEl(s, 'table') as TableEl | undefined;
  if (!table) return;
  const at = Math.floor(r() * table.cells.length);
  const chance = r();
  if (chance < 0.6) {
    const col = Math.floor(r() * table.cols.length);
    const cells = table.cells.map((row, i) => (i === at ? row.map((c, j) => (j === col ? { ...c, ar: `ن${Math.floor(r() * 1e6)}` } : c)) : row));
    return s.patch(['table'], { cells } as Partial<El>);
  }
  if (chance < 0.85 || table.cells.length === 1) {
    const cells = table.cells.toSpliced(at, 0, table.cols.map(() => ({ ar: '', en: '' })));
    return s.patch(['table'], { cells, rows: table.rows.toSpliced(at, 0, 40), h: table.h + 40 } as Partial<El>);
  }
  const rows = table.rows.toSpliced(at, 1);
  s.patch(['table'], { cells: table.cells.toSpliced(at, 1), rows, h: rows.reduce((a, b) => a + b, 0) } as Partial<El>);
}

function drawTimeline(editor: Editor, r: Random) {
  const s = editor.getState();
  const line = getEl(s, 'plan') as TimelineEl | undefined;
  if (!line) return;
  const at = Math.floor(r() * line.items.length);
  const items =
    r() < 0.5
      ? line.items.toSpliced(at, 0, { ...line.items[0], id: `m${Math.floor(r() * 1e9)}` })
      : line.items.map((item, i) => (i === at ? { ...item, title: { ar: `م${Math.floor(r() * 1e6)}`, en: '' } } : item));
  s.patch(['plan'], { items } as Partial<El>);
}

async function step(world: World, devices: Device[], r: Random, ledger: Ledger, rules: Rules) {
  const device = pick(r, devices);
  const tab = pick(r, device.tabs);
  const chance = r();
  if (chance < 0.42) draw(tab, r, ledger, rules);
  else if (chance < 0.56) {
    await device.commit(tab);
    if (r() < 0.7) await device.link.prepare();
  }
  else if (chance < 0.62) {
    const news = tab.news.shift();
    if (news) await tab.tab.pull(news);
  } else if (chance < 0.76) await device.start();
  else if (chance < 0.95) {
    if (world.letters.length) {
      await world.deliver(Math.floor(r() * world.letters.length), pick(r, ['ok', 'ok', 'ok', 'lost', 'no answer', 'twice']));
    }
  } else if (chance < 0.965) await device.reload(r() < 0.6);
  else if (chance < 0.975) {
    if (device.tabs.length < 2) await device.open();
  } else if (chance < 0.985) {
    if (rules.undo) tab.editor.getState().undo();
  } else pass(rules.weeks && r() < 0.4 ? 40 * DAY : 11 * MINUTE);
  pass(r() * 2 * SECOND);
}

/* ------------------------------------------------------------ and then quiet */

const online = async (world: World) => {
  while (world.letters.length) await world.deliver(0, 'ok');
};

/** The network is fine again and nobody draws: a few rounds must be enough. */
async function settleDown(world: World, devices: Device[]) {
  await online(world);
  for (const device of devices) for (const tab of device.tabs) {
    tab.held.clear();
    await tab.tab.release();
  }
  for (let round = 0; round < 12; round++) {
    let calm = true;
    for (const device of devices) {
      for (const tab of device.tabs) await device.commit(tab);
      const before = await device.vault.update('all', (s) => hasWork(s) || s.board.since);
      await device.start();
      await online(world);
      const after = await device.vault.update('all', (s) => hasWork(s) || s.board.since);
      for (const tab of device.tabs) {
        for (const news of tab.news.splice(0)) await tab.tab.pull(news);
        if (tab.tab.dirty()) calm = false;
      }
      if (before !== after || before === true) calm = false;
    }
    if (calm) return;
  }
  throw new Error('still busy after 12 rounds');
}

/** Short enough to read in a failure. */
const copies = (rows: El[]) => rows.map((el) => `${el.id} ${el.version}/${el.nonce}${el.deleted ? ' deleted' : ''}`);
const inOrder = (rows: Record<string, El>) => Object.values(rows).sort((a, b) => (a.id < b.id ? -1 : 1));

async function check(world: World, devices: Device[], ledger: Ledger, rules: Rules) {
  const db = await getDb();
  const [board] = await db.select().from(drawing).where(eq(drawing.id, world.id));
  const stored = await db.select().from(element).where(eq(element.drawingId, world.id));
  const truth = inOrder(Object.fromEntries(stored.map((row) => [row.id, JSON.parse(row.data as unknown as string) as El])));
  expect(board.count).toBe(truth.filter((el) => !el.deleted).length);
  // The server forgets old deletions; a browser may still remember them.
  const kept = new Set(truth.map((el) => el.id));
  const same = (rows: Record<string, El>) => {
    const relevant = inOrder(rows).filter((el) => !el.deleted || kept.has(el.id));
    expect(copies(relevant)).toEqual(copies(truth));
    expect(relevant).toEqual(truth);
  };

  for (const device of devices) {
    await device.vault.update('all', (s) => {
      same(Object.fromEntries(s.els));
      expect([s.pending.size, s.board.unsent, s.board.count]).toEqual([0, 0, board.count]);
    });
    for (const { editor } of device.tabs) {
      const s = editor.getState();
      same(s.base);
      expect([s.title, s.settings]).toEqual([board.title, board.settings]);
    }
  }
  for (const el of truth) {
    if (el.type === 'table') {
      expect([el.cells.length, ...el.cells.map((row) => row.length)]).toEqual([el.rows.length, ...el.rows.map(() => el.cols.length)]);
    }
    if (el.type !== 'shape' || rules.undo) continue;
    for (const leaf of LEAVES) expect(ledger.verdict(`${el.id}.${leaf.name}`, leaf.get(el))).toBeNull();
  }
  expect(ledger.verdict('title', board.title)).toBeNull();
}

/* --------------------------------------------------------------------- runs */

async function run(seed: number) {
  const r = random(seed);
  const id = `sim${seed}`;
  await newBoard(id);
  const world = new World(id);
  const ledger = new Ledger();
  const devices = Array.from({ length: 2 + (seed % 3) }, (_, i) =>
    new Device(`c${i}`, id, i ? { userId: null, token: `${LINK}${id}` } : { userId: OWNER, token: null }, world),
  );
  await world.serve(devices[0], { client: 'first', since: 0, elements: START.map((el) => ({ el, base: null })) });
  for (const device of devices) {
    await device.start();
    await online(world);
    await device.open();
  }
  // Undo brings old values back on purpose, so only half of the runs may use it.
  const rules = rulesOf(seed);
  for (let i = 0; i < STEPS; i++) await step(world, devices, r, ledger, rules);
  await settleDown(world, devices);
  await check(world, devices, ledger, rules);
}

it(`brings everybody to the same board in ${RUNS} random histories`, { timeout: 60_000 }, async () => {
  for (let seed = 1; seed <= RUNS; seed++) {
    await run(seed).catch((error: unknown) => {
      throw new Error(`history ${seed}: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
    });
  }
});
