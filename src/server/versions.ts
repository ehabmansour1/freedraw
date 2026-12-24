import { promisify } from 'node:util';
import { gzip } from 'node:zlib';
import { and, count, desc, eq, isNotNull, sql } from 'drizzle-orm';
import type { VersionMeta } from '@/sync/types';
import type { Board } from './access';
import { getDb, type Db, type Statement } from './db';
import { HttpError } from './errors';
import { MAX_NAMED_VERSIONS } from './limits';
import { drawing, element, version } from './schema';
import { limitStatement, withRoom } from './storage';

const zip = promisify(gzip);

export const newVersionId = () => crypto.randomUUID().replace(/-/g, '').slice(0, 16);

/** Picture ids in stored elements. Only rows that can be pictures are parsed. */
function pictures(rows: { data: string }[]): string[] {
  const ids = new Set<string>();
  for (const { data } of rows) {
    if (!data.includes('"fileId"')) continue;
    const el: { type: string; fileId?: string } = JSON.parse(data);
    if (el.type === 'image' && el.fileId) ids.add(el.fileId);
  }
  return [...ids];
}

/** A board packed for the history. `rows` are its elements as stored, without tombstones. */
export async function pack(board: Pick<Board, 'title' | 'settings'>, rows: { data: string }[]) {
  const elements = rows.map((r) => r.data).join(',');
  const settings = JSON.stringify(board.settings);
  const body = `{"elements":[${elements}],"settings":${settings},"title":${JSON.stringify(board.title)}}`;
  return { data: await zip(body), files: pictures(rows) };
}

const metaColumns = {
  id: version.id,
  name: version.name,
  rev: version.rev,
  count: version.count,
  createdAt: version.createdAt,
};

export async function listVersions(boardId: string): Promise<VersionMeta[]> {
  const db = await getDb();
  return db
    .select(metaColumns)
    .from(version)
    .where(eq(version.drawingId, boardId))
    .orderBy(desc(version.createdAt), desc(version.rev));
}

/** Keeps the board as it is now under a name. Named versions are never cleaned up. */
export async function saveVersion(board: Board, name: string, most = MAX_NAMED_VERSIONS): Promise<VersionMeta> {
  const db = await getDb();
  // Asked before the board is read and packed, which takes long for a big one.
  const [{ named }] = await db
    .select({ named: count() })
    .from(version)
    .where(and(eq(version.drawingId, board.id), isNotNull(version.name)));
  if (named >= most) throw new HttpError(413, 'limit');
  const rows = await db
    .select({ data: element.data })
    .from(element)
    .where(and(eq(element.drawingId, board.id), eq(element.deleted, false)));
  const { data, files } = await pack(board, rows);
  const meta = { id: newVersionId(), name, rev: board.rev, count: rows.length, createdAt: Date.now() };
  const free = sql`(select count(*) from ${version} where drawing_id = ${board.id} and name is not null) < ${most}`;
  const [, , saved] = await withRoom(board.id, () =>
    db.batch([
      db.run(sql`update ${drawing} set bytes = bytes + ${data.length} where id = ${board.id} and ${free}`),
      limitStatement(db, board.id, 0, free),
      db.run(sql`
        insert into ${version} (id, drawing_id, name, rev, count, created_at, files, data)
        select ${meta.id}, ${board.id}, ${name}, ${meta.rev}, ${meta.count}, ${meta.createdAt}, ${JSON.stringify(files)}, ${data}
        where ${free}`),
    ]),
  );
  if (!saved.rowsAffected) throw new HttpError(413, 'limit');
  return meta;
}

/** Deletes a named version. The automatic ones make room by themselves. */
export async function removeVersion(boardId: string, versionId: string): Promise<void> {
  const db = await getDb();
  const it = and(eq(version.id, versionId), eq(version.drawingId, boardId), isNotNull(version.name));
  const [, gone] = await db.batch([
    db
      .update(drawing)
      .set({ bytes: sql`${drawing.bytes} - coalesce((select length(${version.data}) from ${version} where ${it}), 0)` })
      .where(eq(drawing.id, boardId)),
    db.delete(version).where(it).returning({ id: version.id }),
  ]);
  if (!gone.length) throw new HttpError(404, 'not_found');
}

/** The stored VersionContent as gzipped JSON. */
export async function readVersion(boardId: string, versionId: string): Promise<Uint8Array<ArrayBuffer>> {
  const db = await getDb();
  const [row] = await db
    .select({ data: version.data })
    .from(version)
    .where(and(eq(version.id, versionId), eq(version.drawingId, boardId)));
  if (!row) throw new HttpError(404, 'not_found');
  return new Uint8Array(row.data);
}

/**
 * Statements that keep the state from before a push as an automatic version.
 * `snapshotAt` is compared again, so two pushes at the same moment make one
 * snapshot. The first statement stores it, if there is anything to store.
 * `spare`: bytes left. Counting them again is up to the caller.
 */
export async function snapshotStatements(
  db: Db, board: Board, rows: { data: string }[], spare: number, now: number, guard = false,
): Promise<Statement[]> {
  const due = and(eq(drawing.id, board.id), eq(drawing.snapshotAt, board.snapshotAt));
  const checked = db.update(drawing).set({ snapshotAt: now }).where(due);
  // An empty board is nothing to go back to.
  if (!rows.length) return [checked];
  const { data, files } = await pack(board, rows);
  // The drawing itself needs what is left more than its history does.
  if (data.length > spare) return [checked];
  return [
    db.run(sql`
      insert into ${version} (id, drawing_id, name, rev, count, created_at, guard, files, data)
      select ${newVersionId()}, id, null, ${board.rev}, ${rows.length}, ${board.updatedAt}, ${guard ? 1 : 0}, ${JSON.stringify(files)}, ${data}
      from ${drawing} where ${due}`),
    checked,
  ];
}
