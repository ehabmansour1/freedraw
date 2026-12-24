import { and, eq, gt, inArray, ne, sql, type SQL } from 'drizzle-orm';
import type { Copy } from '@/sync/types';
import { boardColumns } from './access';
import { connectedTo } from './connections';
import type { Db } from './db';
import { MAX_ACCOUNT_BYTES, MAX_BOARD_BYTES, MAX_PEERS, PAGE_BYTES, PRESENCE_TTL, SNAPSHOT_EVERY } from './limits';
import { attempt, drawing, element, presence, receipt } from './schema';
import { elementBytes } from './storage';

/** Every read of the sync route. All of them run inside batches, never alone. */

const boardId = (which: SQL | undefined) => sql`(select ${drawing.id} from ${drawing} where ${which})`;

/** Ids travel as one JSON value, because a statement only takes so many parameters. */
export const idList = (ids: string[]) => sql`(select value from json_each(${JSON.stringify(ids)}))`;

export const boardOf = (db: Db, which: SQL | undefined) =>
  db.select({ ...boardColumns, assisted: connectedTo(sql`${drawing.ownerId}`) }).from(drawing).where(which);

/** Bytes left on the board and in the account of its owner, below zero when there are too many already. */
export const spareOf = (db: Db, which: SQL | undefined) =>
  db
    .select({ bytes: sql<number>`min(
      ${MAX_BOARD_BYTES} - (select bytes from ${drawing} where ${which}),
      ${MAX_ACCOUNT_BYTES} - sum(${drawing.bytes}))` })
    .from(drawing)
    .where(eq(drawing.ownerId, sql`(select ${drawing.ownerId} from ${drawing} where ${which})`));

export interface Cursor {
  since: number;
  after?: string;
}

export interface PageRow {
  id: string;
  rev: number;
  deleted: boolean;
  data: string;
  /** Rows after the cursor, also those that did not fit. */
  total: number;
}

/**
 * Rows after the cursor, oldest change first, until the answer is full. Without
 * `after` it starts from the beginning when deletions since then are forgotten
 * already; the later pieces of a cut answer must not start over again.
 */
export function pageOf(db: Db, which: SQL | undefined, { since, after }: Cursor) {
  const from = after
    ? sql`${since}`
    : sql`(select case when ${since} < ${drawing.purgedRev} or ${since} > ${drawing.rev} then 0 else ${since} end
        from ${drawing} where ${which})`;
  const next = after
    ? and(sql`${element.rev} >= ${from}`, sql`(${element.rev} > ${from} or ${element.id} > ${after})`)
    : gt(element.rev, from);
  const rows = db
    .select({
      id: element.id,
      rev: element.rev,
      deleted: element.deleted,
      data: element.data,
      before: sql<number>`sum(${elementBytes}) over (order by ${element.rev}, ${element.id}) - ${elementBytes}`.as('before'),
      total: sql<number>`count(*) over ()`.as('total'),
    })
    .from(element)
    .where(and(eq(element.drawingId, boardId(which)), next))
    .as('page');
  return db
    .select({ id: rows.id, rev: rows.rev, deleted: rows.deleted, data: rows.data, total: rows.total })
    .from(rows)
    .where(sql`${rows.before} < ${PAGE_BYTES}`)
    .orderBy(rows.rev, rows.id);
}

export type PeerRow = Pick<typeof presence.$inferSelect, 'client' | 'seenAt' | 'data'>;

export const peersOf = (db: Db, which: SQL | undefined, client: string, now: number) =>
  db
    .select({ client: presence.client, seenAt: presence.seenAt, data: presence.data })
    .from(presence)
    .where(
      and(
        eq(presence.drawingId, boardId(which)),
        ne(presence.client, client),
        gt(presence.seenAt, now - PRESENCE_TTL),
      ),
    )
    .limit(MAX_PEERS);

export interface StoredRow extends Copy {
  id: string;
  deleted: boolean;
  search: string;
  bytes: number;
}

export const storedCopies = (db: Db, which: SQL | undefined, ids: string[]) =>
  db
    .select({
      id: element.id, version: element.version, nonce: element.nonce, deleted: element.deleted, search: element.search,
      bytes: elementBytes,
    })
    .from(element)
    .where(and(eq(element.drawingId, boardId(which)), inArray(element.id, idList(ids))));

/** The whole board as it is before a push, but only when an automatic version is due. */
export const boardForSnapshot = (db: Db, which: SQL | undefined, now: number) =>
  db
    .select({ data: element.data })
    .from(element)
    .where(
      and(
        eq(element.drawingId, boardId(and(which, sql`${drawing.snapshotAt} <= ${now - SNAPSHOT_EVERY}`))),
        eq(element.deleted, false),
      ),
    );

export const receiptOf = (db: Db, which: SQL | undefined, client: string) =>
  db
    .select()
    .from(receipt)
    .where(and(eq(receipt.drawingId, boardId(which)), eq(receipt.client, client)));

export const countOf = (db: Db, key: string, now: number) =>
  db
    .select({ count: attempt.count })
    .from(attempt)
    .where(and(eq(attempt.key, key), gt(attempt.until, now)));

/** A pushed copy as the statements see it: [id, version, nonce]. */
export type Claim = [id: string, version: number, nonce: number];

/**
 * For every pushed element that exists: null when it is this very copy, else
 * the copy that is there. CROSS JOIN keeps the order of the tables: looking up
 * each claim by key takes a moment, going through the claims for each row does not.
 */
export const outcomeOf = (db: Db, id: string, claims: Claim[]) =>
  db
    .select({
      id: sql<string>`e.id`,
      other: sql<string | null>`case
        when e.version = p.value ->> '$[1]' and e.nonce = p.value ->> '$[2]' then null
        else e.data end`,
    })
    .from(sql`json_each(${JSON.stringify(claims)}) as p cross join ${element} as e`)
    .where(sql`e.drawing_id = ${id} and e.id = p.value ->> '$[0]'`);
