import { eq, sql, type SQL } from 'drizzle-orm';
import { takeAttempt, type Limit } from './attempts';
import { getDb, type Db, type Statement } from './db';
import { HttpError } from './errors';
import {
  DAILY_VERSIONS, HOURLY_VERSIONS, KEEP_WHEN_FULL, MAX_ACCOUNT_BYTES, MAX_BOARD_BYTES, TOMBSTONE_TTL, UNUSED_IMAGE_TTL, type Leftovers,
} from './limits';
import { drawing, element, file, thumb, version } from './schema';

/**
 * What a board takes, so that nobody can fill the database for everybody.
 * `drawing.bytes` adds up its elements (deleted ones too), pictures, thumbnail
 * and versions. Every write keeps it right in its own transaction, and a
 * recount every now and then corrects what went past it.
 */

/** Bytes of a stored element. A plain length() would count letters. */
export const elementBytes = sql<number>`length(cast(${element.data} as blob))`;

export function recountStatement(db: Db, id: string): Statement {
  const sum = (table: SQL, bytes: SQL) => sql`(select coalesce(sum(${bytes}), 0) from ${table} where drawing_id = ${id})`;
  const blob = sql`length(data)`;
  const all = [sum(sql`${element}`, elementBytes), ...[file, thumb, version].map((table) => sum(sql`${table}`, blob))];
  return db.update(drawing).set({ bytes: sql.join(all, sql` + `) }).where(eq(drawing.id, id));
}

/**
 * Comes after a write that adds something. NULL breaks NOT NULL and with it the
 * whole transaction, which is the only way a batch can stop itself when the
 * board or the account of its owner got too big. `when`: the write added something.
 */
export const limitStatement = (db: Db, id: string, slack = 0, when: SQL = sql`true`): Statement =>
  db.run(sql`
    update ${drawing} set bytes = null
    where id = ${id} and ${when} and (bytes > ${MAX_BOARD_BYTES + slack} or
      (select sum(one.bytes) from ${drawing} as one where one.owner_id = ${drawing.ownerId}) > ${MAX_ACCOUNT_BYTES + slack})`);

/** Did a transaction stop itself because the board got too big? */
export const isFull = (error: unknown, by: 'count' | 'bytes') =>
  error instanceof Error && `${error.message} ${error.cause}`.includes(`drawing.${by}`);

/**
 * Forgets the oldest deletions and automatic versions. A deletion that is gone
 * raises purgedRev: whoever has not heard of it by then reads the board afresh.
 */
export function leftoverStatements(db: Db, id: string, now: number, keep: Leftovers): Statement[] {
  const old = sql`
    from (
      select id, rev, changed_at, data ->> '$.fileId' as picture,
        row_number() over newest as place, sum(${elementBytes}) over newest as bytes
      from ${element} where drawing_id = ${id} and deleted = 1
      window newest as (order by rev desc, id))
    where changed_at < ${now - TOMBSTONE_TTL} or (
      (place > ${keep.deletions} or bytes > ${keep.deletionBytes})
      and (picture is null or changed_at < ${now - UNUSED_IMAGE_TTL}))`;
  return [
    db
      .update(drawing)
      .set({ purgedRev: sql`max(${drawing.purgedRev}, coalesce((select max(rev) ${old}), 0))` })
      .where(eq(drawing.id, id)),
    db.run(sql`delete from ${element} where drawing_id = ${id} and id in (select id ${old})`),
    thinHistory(db, id, now, keep),
  ];
}

const HOUR = 3_600_000;

/** So many of the versions that show what a person had before an AI app changed it outlast the rest. */
const GUARDS = 10;

/** Deletes the automatic versions that matter least, see Leftovers. */
const thinHistory = (db: Db, id: string, now: number, keep: Leftovers): Statement =>
  db.run(sql`
    delete from ${version} where id in (
      select id from (
        select id, row_number() over worth as place, sum(size) over worth as bytes
        from (
          select id, created_at, rev, length(data) as size, case
            when row_number() over (order by created_at desc, rev desc, id) = 1 then 0
            when guard and row_number() over (partition by guard order by created_at desc, rev desc, id) <= ${GUARDS} then 1
            when row_number() over (order by created_at desc, rev desc, id) <= ${keep.newest} then 2
            when created_at > ${now - HOURLY_VERSIONS} and
              row_number() over (partition by cast(created_at / ${HOUR} as integer) order by created_at, rev, id) = 1 then 3
            when created_at > ${now - DAILY_VERSIONS} and
              row_number() over (partition by cast(created_at / ${24 * HOUR} as integer) order by created_at, rev, id) = 1 then 3
            else 5 - guard end as tier
          from ${version} where drawing_id = ${id} and name is null)
        window worth as (order by tier, created_at desc, rev desc, id))
      where place > 1 and (place > ${keep.versions} or bytes > ${keep.versionBytes}))`);

/** Pictures on the board, and those deleted so recently that an undo may bring them back. A shortened deletion names none. */
const inUse = (id: string, now: number) => sql`
  select data ->> '$.fileId' from ${element}
  where drawing_id = ${id} and (deleted = 0 or changed_at >= ${now - UNUSED_IMAGE_TTL}) and data ->> '$.fileId' is not null`;

/** Nothing new fits into the history of a full board, so its last automatic version would keep deleted pictures for ever. */
const pinningVersions = (db: Db, id: string, now: number): Statement =>
  db.run(sql`
    delete from ${version} where drawing_id = ${id} and name is null and exists (
      select 1 from json_each(${version.files}) as f where f.value not in (${inUse(id, now)}))`);

/** Pictures that no element and no version shows any more. */
export const unusedPictures = (db: Db, id: string, now: number): Statement =>
  db.run(sql`
    delete from ${file}
    where drawing_id = ${id}
      and created_at < ${now - UNUSED_IMAGE_TTL}
      and id not in (${inUse(id, now)})
      and id not in (
        select f.value from ${version}, json_each(version.files) as f where version.drawing_id = ${id})`);

/** The search reads the whole board, so it does not follow every try to put more on a full one. */
const SEARCH: Limit = { purpose: 'make-room', max: 20, window: 10 * 60_000 };

/** Throws away what a full board can do without. False when that has just been done often enough. */
export async function makeRoom(id: string): Promise<boolean> {
  if (await takeAttempt(SEARCH, id)) return false;
  const db = await getDb();
  const now = Date.now();
  const [first, ...rest] = leftoverStatements(db, id, now, KEEP_WHEN_FULL);
  await db.batch([first, ...rest, pinningVersions(db, id, now), unusedPictures(db, id, now), recountStatement(db, id)]);
  return true;
}

/** Runs a write that ends in a limitStatement, on a full board once more after making room. */
export async function withRoom<T>(id: string, write: () => Promise<T>): Promise<T> {
  for (let again = true; ; again = false) {
    try {
      return await write();
    } catch (error) {
      if (!isFull(error, 'bytes')) throw error;
      if (!again || !(await makeRoom(id))) throw new HttpError(413, 'limit');
    }
  }
}
