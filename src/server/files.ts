import { and, eq, gt, sql } from 'drizzle-orm';
import { reachable, type Caller } from './access';
import { getDb } from './db';
import { HttpError } from './errors';
import { MAX_IMAGES, SLACK_BYTES } from './limits';
import { drawing, file, thumb } from './schema';
import { limitStatement, recountStatement, unusedPictures, withRoom } from './storage';
import { sniffImage } from './validate';

export interface Picture {
  mime: string;
  data: Uint8Array<ArrayBuffer>;
}

const toPicture = (row: { mime: string; data: Buffer }): Picture => ({ mime: row.mime, data: new Uint8Array(row.data) });

function requireImage(data: Uint8Array): string {
  const mime = sniffImage(data);
  if (!mime) throw new HttpError(415, 'unsupported');
  return mime;
}

/** One query answers both "may they" and "is it there", because pictures load by the dozen. */
export async function readFile(boardId: string, fileId: string, who: Caller): Promise<Picture> {
  const db = await getDb();
  const [row] = await db
    .select({ mime: file.mime, data: file.data })
    .from(file)
    .innerJoin(drawing, eq(drawing.id, file.drawingId))
    .where(and(reachable(boardId, who), eq(file.id, fileId)));
  if (!row) throw new HttpError(404, 'not_found');
  return toPicture(row);
}

/** Stores a picture once. The id is a hash of the content, so an existing one is left alone. */
export async function saveFile(boardId: string, fileId: string, data: Uint8Array): Promise<void> {
  const mime = requireImage(data);
  const db = await getDb();
  const isNew = sql`
    (select count(*) from ${file} where drawing_id = ${boardId}) < ${MAX_IMAGES}
    and not exists (select 1 from ${file} where drawing_id = ${boardId} and id = ${fileId})`;
  const insert = async () => {
    const [, , , found] = await db.batch([
      db.run(sql`update ${drawing} set bytes = bytes + ${data.byteLength} where id = ${boardId} and ${isNew}`),
      limitStatement(db, boardId, 0, isNew),
      db.run(sql`
        insert into ${file} (drawing_id, id, mime, created_at, data)
        select ${boardId}, ${fileId}, ${mime}, ${Date.now()}, ${data} where ${isNew}`),
      db
        .select({ id: file.id })
        .from(file)
        .where(and(eq(file.drawingId, boardId), eq(file.id, fileId))),
    ]);
    return found.length > 0;
  };
  if (await withRoom(boardId, insert)) return;
  // As many pictures as a board can have: those nobody uses make way.
  await db.batch([unusedPictures(db, boardId, Date.now()), recountStatement(db, boardId)]);
  if (!(await withRoom(boardId, insert))) throw new HttpError(413, 'limit');
}

/** An empty board has no picture: the last one would show what was deleted. */
export async function readThumb(boardId: string, who: Caller): Promise<Picture> {
  const db = await getDb();
  const [row] = await db
    .select({ mime: thumb.mime, data: thumb.data })
    .from(thumb)
    .innerJoin(drawing, eq(drawing.id, thumb.drawingId))
    .where(and(reachable(boardId, who), gt(drawing.count, 0)));
  if (!row) throw new HttpError(404, 'not_found');
  return toPicture(row);
}

/** Replaces the thumbnail and returns the revision it stands for. */
export async function saveThumb(boardId: string, bytes: Uint8Array): Promise<number> {
  const row = { mime: requireImage(bytes), data: Buffer.from(bytes) };
  const db = await getDb();
  const before = sql`coalesce((select length(${thumb.data}) from ${thumb} where ${thumb.drawingId} = ${boardId}), 0)`;
  const [[board]] = await withRoom(boardId, () =>
    db.batch([
      db
        .update(drawing)
        .set({ thumbRev: sql`${drawing.rev}`, bytes: sql`${drawing.bytes} + ${bytes.byteLength} - ${before}` })
        .where(eq(drawing.id, boardId))
        .returning({ thumbRev: drawing.thumbRev }),
      limitStatement(db, boardId, SLACK_BYTES),
      db
        .insert(thumb)
        .values({ drawingId: boardId, ...row })
        .onConflictDoUpdate({ target: thumb.drawingId, set: row }),
    ]),
  );
  return board.thumbRev;
}
