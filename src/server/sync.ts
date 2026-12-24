import { eq, type SQL } from 'drizzle-orm';
import type { El } from '@/engine/types';
import { equal } from '@/sync/merge';
import type { Accepted, Copy, Peer, RejectedElement, Role } from '@/sync/types';
import { isAiClient, reachable, requireRole, roleOf, type Board, type Caller } from './access';
import { getDb, type Db, type Statement } from './db';
import { HttpError } from './errors';
import { KEEP, MAX_ELEMENTS, MAX_VERSION_JUMP, NUDGE_BYTES, PAGE_BYTES, PRESENCE_TTL, SLACK_BYTES, SNAPSHOT_EVERY } from './limits';
import { drawing } from './schema';
import { isFull, leftoverStatements, limitStatement, makeRoom, recountStatement } from './storage';
import {
  boardForSnapshot, boardOf, countOf, outcomeOf, pageOf, peersOf, receiptOf, spareOf, storedCopies,
  type Claim, type Cursor, type PageRow, type PeerRow, type StoredRow,
} from './sync-read';
import {
  countStatement, forgetReceipts, hasChanges, presenceStatements, pushStatements, receiptStatement, type Changes,
} from './sync-write';
import { checkPolls, PUSHES, pushKey } from './throttle';
import { copySchema, elementSchema, namedSchema, type SyncInput } from './validate';
import { snapshotStatements } from './versions';

/**
 * One request of the sync protocol (docs/ARCHITECTURE.md).
 *
 * The database is remote, so the work is packed into at most two batches: one
 * that reads what the decisions need, and one that writes and reads the answer
 * in a single transaction. The second batch checks every decision again, which
 * keeps it right when two devices push at the same moment.
 */
export async function syncBoard(id: string, who: Caller, input: SyncInput): Promise<string> {
  const db = await getDb();
  const which = reachable(id, who);
  const writes = !!input.elements?.length || input.title !== undefined || input.settings !== undefined;
  if (writes) return push(db, id, who, input);

  checkPolls(who, id);
  const now = Date.now();
  const [[board], rows, peers] = await db.batch([
    boardOf(db, which),
    pageOf(db, which, input),
    peersOf(db, which, input.client, now),
  ]);
  if (!board) throw new HttpError(404, 'not_found');
  const role = roleOf(board, who);
  // Viewers of a public link stay anonymous: they are neither shown nor told who is here.
  if (input.presence && role !== 'view') {
    const [first, ...rest] = presenceStatements(db, id, input.client, input.presence, now);
    await db.batch([first, ...rest]);
  }
  return answer({ board, role, reset: mustReset(input, board.rev, board), rows, peers });
}

/** Two pushes that fill a board at the same moment: the slower one decides again. */
const TRIES = 3;

async function push(db: Db, id: string, who: Caller, input: SyncInput): Promise<string> {
  for (let left = TRIES - 1; ; left--) {
    try {
      return await tryPush(db, id, who, input);
    } catch (error) {
      // See pushStatements and limitStatement: a board over its limit violates NOT NULL on purpose.
      const tooBig = isFull(error, 'bytes');
      if (!tooBig && !isFull(error, 'count')) throw error;
      if (!left) throw new HttpError(413, 'limit');
      // Also counts again, in case the number the push was judged by was wrong.
      if (tooBig) await makeRoom(id);
    }
  }
}

/** `searched`: the board has already lost what it can do without. */
async function tryPush(db: Db, id: string, who: Caller, input: SyncInput, searched = false): Promise<string> {
  const now = Date.now();
  const which = reachable(id, who);
  const { valid, rejected } = check(input.elements ?? []);
  const key = pushKey(who, id);
  const [[board], [spare], stored, before, [earlier], [used]] = await db.batch([
    boardOf(db, which),
    spareOf(db, which),
    storedCopies(db, which, valid.map((p) => p.el.id)),
    boardForSnapshot(db, which, now),
    receiptOf(db, which, input.client),
    countOf(db, key, now),
  ]);
  if (!board) throw new HttpError(404, 'not_found');
  const role = roleOf(board, who);
  requireRole(role, 'edit');
  if (used && used.count >= PUSHES.max(who)) throw new HttpError(429, 'busy');

  const old = new Map(stored.map((row) => [row.id, row]));
  const { winners, claims, full, ignored, crowded, grows, left } = judge(valid, old, board, spare.bytes);
  if (crowded && !searched && (await makeRoom(id))) return tryPush(db, id, who, input, true);
  // Editing beats deleting, for a whole board too. Its link is closed in the trash, so only the owner gets here.
  // An AI app never brings a board back by the way: the person may have put it there while the app was at it.
  const byApp = isAiClient(input.client);
  if (byApp && board.trashedAt !== null) throw new HttpError(409, 'trashed');
  const revive = board.trashedAt !== null && winners.some(({ el }) => !el.deleted);
  const changes: Changes = { winners, revive, ...metaChanges(input, board) };
  const statements: Statement[] = [countStatement(db, key, PUSHES.window, now)];
  if (winners.length && board.snapshotAt <= now - SNAPSHOT_EVERY) {
    statements.push(
      ...(await snapshotStatements(db, board, before, left, now)),
      ...leftoverStatements(db, id, now, KEEP),
      recountStatement(db, id),
    );
  }
  if (hasChanges(changes)) {
    statements.push(...pushStatements(db, board, changes, old, now, byApp));
    // Beyond the slack already, judge only lets in what the same push makes room for.
    if (grows && spare.bytes > -SLACK_BYTES) statements.push(limitStatement(db, id, SLACK_BYTES));
    if (input.push) {
      const { client, push: name, title, settings } = input;
      statements.push(receiptStatement(db, id, { client, push: name, claims, title, settings }, now));
      if (!earlier) statements.push(forgetReceipts(db, id));
    }
  }
  if (input.presence) statements.push(...presenceStatements(db, id, input.client, input.presence, now));

  // Judged before the push raises rev: a cursor from the future starts over.
  const cursor = input.since > board.rev ? { since: 0 } : input;
  const self = eq(drawing.id, id);
  const [[after], outcome, [note], rows, peers] = await runBatch(db, statements, id, self, claims, input.client, cursor, now);
  if (!after) throw new HttpError(404, 'not_found');

  const remembered = [note, earlier].find((n) => n && n.push === input.push);
  const same = new Set([...outcome.filter((o) => o.other === null).map((o) => o.id), ...(remembered?.elements ?? [])]);
  const accepted: Accepted = {
    elements: [...claims.map(([el]) => el).filter((el) => same.has(el)), ...ignored],
    ...((remembered?.title || (input.title !== undefined && after.title === input.title)) && { title: true }),
    ...((remembered?.settings || (input.settings && equal(after.settings, input.settings))) && { settings: true }),
  };
  const conflicts = outcome.filter((o) => o.other !== null && !same.has(o.id)).map((o) => ({ id: o.id, data: o.other! }));
  return answer({
    board: after, role, reset: mustReset(input, board.rev, after), rows, peers, accepted, conflicts,
    rejected: [...rejected, ...full],
  });
}

/** Runs everything in one transaction and hands back the results of the reads. */
async function runBatch(
  db: Db, statements: Statement[], id: string, self: SQL, claims: Claim[], client: string, cursor: Cursor, now: number,
) {
  const reads = [
    boardOf(db, self), outcomeOf(db, id, claims), receiptOf(db, self, client), pageOf(db, self, cursor), peersOf(db, self, client, now),
  ] as const;
  const [first, ...rest] = [...statements, ...reads];
  const results: unknown[] = await db.batch([first, ...rest]);
  type Results = { [K in keyof typeof reads]: Awaited<(typeof reads)[K]> };
  return results.slice(statements.length) as unknown as Results;
}

/* ----------------------------------------------------------------- deciding */

interface Pushed {
  el: El;
  base: Copy | null;
}

/** Separates broken elements from the ones that follow the rules. */
function check(pushed: unknown[]) {
  const valid = new Map<string, Pushed>();
  const rejected: RejectedElement[] = [];
  for (const raw of pushed) {
    const named = namedSchema.safeParse(raw);
    // Without an id there is nothing to say about it.
    if (!named.success) continue;
    const el = elementSchema.safeParse(named.data.el);
    const base = copySchema.safeParse((raw as { base?: unknown }).base ?? null);
    if (el.success && base.success) valid.set(el.data.id, { el: el.data, base: base.data });
    else rejected.push({ id: named.data.el.id, code: 'invalid' });
  }
  return { valid: [...valid.values()], rejected };
}

const sameCopy = (a: Copy | null | undefined, b: Copy | null | undefined) =>
  a?.version === b?.version && a?.nonce === b?.nonce;

/**
 * Chooses what to store: elements made from the copy that is still here, and
 * those whose row is gone. The others only get an answer. `spare`: bytes left.
 */
function judge(valid: Pushed[], old: Map<string, StoredRow>, board: Board, spare: number) {
  const winners: Pushed[] = [];
  const claims: Claim[] = [];
  const full: RejectedElement[] = [];
  // Nobody here ever had these, so there is nothing to delete, and storing them would only take room.
  const unknown = ({ el }: Pushed) => el.deleted && !old.has(el.id);
  const ignored = valid.filter(unknown).map(({ el }) => el.id);
  const known = valid.filter((p) => !unknown(p));
  const gains = ({ el }: Pushed) => Number(!el.deleted) - Number(old.has(el.id) && !old.get(el.id)!.deleted);
  const fits = ({ el, base }: Pushed) => !old.has(el.id) || (sameCopy(old.get(el.id), base) && !sameCopy(old.get(el.id), el));
  const growth = new Map(
    known.filter(fits).map((p) => [p, Buffer.byteLength(JSON.stringify(p.el)) - (old.get(p.el.id)?.bytes ?? 0)]),
  );
  // What goes or shrinks comes first: it makes room for the rest.
  let room = MAX_ELEMENTS - board.count;
  let left = Math.max(0, spare);
  for (const [pushed, bytes] of growth) {
    room -= Math.min(0, gains(pushed));
    left -= Math.min(0, bytes);
  }
  const slack = Math.max(0, SLACK_BYTES + Math.min(0, spare));
  let crowded = false;
  let grows = false;
  for (const pushed of known) {
    const top = (old.get(pushed.el.id)?.version ?? 0) + MAX_VERSION_JUMP;
    let el = pushed.el.version > top ? { ...pushed.el, version: top } : pushed.el;
    const bytes = growth.get(pushed);
    if (bytes !== undefined) {
      // One element has to fit in an answer, or nobody could open the board any more.
      if (!el.deleted && bytes > 0 && bytes + (old.get(el.id)?.bytes ?? 0) > PAGE_BYTES) {
        full.push({ id: el.id, code: 'limit' });
        continue;
      }
      const tooBig = bytes > 0 && bytes > left + (bytes <= NUDGE_BYTES ? slack : 0);
      crowded ||= tooBig;
      if (!el.deleted && (tooBig || (gains(pushed) > 0 && room <= 0))) {
        full.push({ id: el.id, code: 'limit' });
        continue;
      }
      // A deletion always passes, if need be without what the element said.
      if (tooBig) el = JSON.parse(bareDeletion(JSON.stringify(el))) as El;
      else {
        left -= Math.max(0, bytes);
        grows ||= bytes > NUDGE_BYTES;
      }
      room -= Math.max(0, gains(pushed));
      winners.push({ el, base: pushed.base });
    }
    claims.push([el.id, el.version, el.nonce]);
  }
  return { winners, claims, full, ignored, crowded, grows, left };
}

function metaChanges({ title, settings, was }: SyncInput, board: Board): Pick<Changes, 'title' | 'settings'> {
  const newTitle = title !== undefined && title !== board.title && (was?.title === undefined || was.title === board.title);
  const newSettings = settings && !equal(settings, board.settings) && (!was?.settings || equal(was.settings, board.settings));
  return {
    ...(newTitle && { title: { to: title, from: was?.title } }),
    ...(newSettings && { settings: { to: settings, from: was?.settings && board.settings } }),
  };
}

/** The cursor misses deletions, or is ahead of a board that came back from a backup. */
const mustReset = ({ since, after }: Cursor, rev: number, { purgedRev }: Board) =>
  since > 0 && !after && (since > rev || since < purgedRev);

/* ---------------------------------------------------------------- answering */

interface Outcome {
  board: Board & { assisted: number };
  role: Role;
  reset: boolean;
  rows: PageRow[];
  peers: PeerRow[];
  accepted?: Accepted;
  conflicts?: { id: string; data: string }[];
  rejected?: RejectedElement[];
}

/**
 * What a viewer learns about a deletion: which element goes, not what it said.
 * The row itself stays whole, because undo and merging need it.
 */
function bareDeletion(data: string): string {
  const { id, type, z, version, nonce, updated } = JSON.parse(data) as El;
  return JSON.stringify({ id, type, z, version, nonce, updated, deleted: true });
}

/** Builds the SyncResponse as text: stored elements are JSON already and can be many. */
function answer({ board, role, reset, rows, peers, accepted, conflicts = [], rejected }: Outcome): string {
  let room = PAGE_BYTES;
  const sent: string[] = [];
  // One that does not fit is not lost: it is not accepted either, so the client asks again.
  for (const { data } of conflicts) if ((room -= Buffer.byteLength(data)) > 0) sent.push(data);
  const known = new Set(conflicts.map((c) => c.id));
  const page: string[] = [];
  let last: PageRow | undefined;
  let read = 0;
  for (const row of rows) {
    const data = row.deleted && role === 'view' ? bareDeletion(row.data) : row.data;
    const twice = known.has(row.id) && sent.length === conflicts.length;
    if (!twice && read && (room -= Buffer.byteLength(data)) <= 0) break;
    if (!twice) page.push(data);
    last = row;
    read++;
  }
  const more = last && read < last.total ? last : undefined;
  const now = Date.now();
  // An app that was disconnected is gone at once, though the board still remembers it for a while.
  const here = board.assisted ? peers : peers.filter(({ client }) => !isAiClient(client));
  const others = here.map(({ client, seenAt, data: { turns, ...data } }): Peer => {
    // Slides are turned for the owner only, and not for a presentation that begins later.
    const fresh = role === 'owner' ? turns?.filter(({ key }) => key > now - PRESENCE_TTL) : undefined;
    return { id: client, ...data, ...(fresh?.length && { turns: fresh }), seen: seenAt };
  });
  const rest = {
    title: board.title,
    settings: board.settings,
    role,
    shareMode: board.shareMode,
    ...(role === 'owner' && board.assisted && { assisted: true }),
    peers: role === 'view' ? [] : others,
    ...(more && { more: true, after: more.id }),
    ...(reset && { reset }),
    ...(accepted && { accepted }),
    ...(rejected?.length && { rejected }),
  };
  return (
    `{"rev":${more?.rev ?? board.rev},"elements":[${page.join(',')}],` +
    (sent.length ? `"conflicts":[${sent.join(',')}],` : '') +
    JSON.stringify(rest).slice(1)
  );
}
