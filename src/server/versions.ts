import { promisify } from 'node:util';
import { gunzip, gzip } from 'node:zlib';
import { and, desc, eq, sql } from 'drizzle-orm';
import type { VersionMeta } from '@/sync/types';
import type { Board } from './access';
import { getDb, type Db } from './db';
import { HttpError } from './errors';
import { KEEP_SNAPSHOTS, MAX_NAMED_VERSIONS } from './limits';
import { drawing, element, version } from './schema';

const zip = promisify(gzip);
const unzip = promisify(gunzip);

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
export async function saveVersion(board: Board, name: string): Promise<VersionMeta> {
  const db = await getDb();
  const rows = await db
    .select({ data: element.data })
    .from(element)
    .where(and(eq(element.drawingId, board.id), eq(element.deleted, false)));
  const { data, files } = await pack(board, rows);
  const meta = { id: newVersionId(), name, rev: board.rev, count: rows.length, createdAt: Date.now() };
  const saved = await db.run(sql`
    insert into ${version} (id, drawing_id, name, rev, count, created_at, files, data)
    select ${meta.id}, ${board.id}, ${name}, ${meta.rev}, ${meta.count}, ${meta.createdAt}, ${JSON.stringify(files)}, ${data}
    where (select count(*) from ${version} where drawing_id = ${board.id} and name is not null) < ${MAX_NAMED_VERSIONS}`);
  if (!saved.rowsAffected) throw new HttpError(413, 'limit');
  return meta;
}

/** The stored VersionContent as JSON text. */
export async function readVersion(boardId: string, versionId: string): Promise<string> {
  const db = await getDb();
  const [row] = await db
    .select({ data: version.data })
    .from(version)
    .where(and(eq(version.id, versionId), eq(version.drawingId, boardId)));
  if (!row) throw new HttpError(404, 'not_found');
  return (await unzip(row.data)).toString('utf8');
}

/**
 * Statements that keep the state from before a push as an automatic version and
 * drop the oldest ones. `snapshotAt` is compared again, so two pushes at the
 * same moment make one snapshot.
 */
export async function snapshotStatements(db: Db, board: Board, rows: { data: string }[], now: number) {
  const due = and(eq(drawing.id, board.id), eq(drawing.snapshotAt, board.snapshotAt));
  const checked = db.update(drawing).set({ snapshotAt: now }).where(due);
  // An empty board is nothing to go back to.
  if (!rows.length) return [checked];
  const { data, files } = await pack(board, rows);
  const automatic = sql`drawing_id = ${board.id} and name is null`;
  return [
    db.run(sql`
      insert into ${version} (id, drawing_id, name, rev, count, created_at, files, data)
      select ${newVersionId()}, id, null, ${board.rev}, ${rows.length}, ${board.updatedAt}, ${JSON.stringify(files)}, ${data}
      from ${drawing} where ${due}`),
    checked,
    db.run(sql`
      delete from ${version} where ${automatic} and id not in (
        select id from ${version} where ${automatic} order by created_at desc, rev desc limit ${KEEP_SNAPSHOTS})`),
  ];
}
