import { randomBytes } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import type { DrawingMeta, ShareInfo, ShareRequest } from '@/sync/types';
import { boardColumns, openBoard, sharedBy, type Caller } from './access';
import { getDb } from './db';
import { toMeta } from './drawings';
import { HttpError } from './errors';
import type { Picture } from './files';
import { displayName } from './names';
import { drawing, thumb, user } from './schema';

/** 144 random bits, 24 characters: nobody finds a board by guessing. */
const newToken = () => randomBytes(18).toString('base64url');

/** Turning sharing off forgets the token, so an old link stays dead when it is turned on again. */
export async function shareBoard(id: string, who: Caller, { mode, rotate }: ShareRequest): Promise<DrawingMeta> {
  await openBoard(id, who, 'owner');
  const db = await getDb();
  const token = newToken();
  const [board] = await db
    .update(drawing)
    .set({
      shareMode: mode,
      // Coalescing in the database keeps two quick clicks on one link.
      shareToken: mode === 'off' ? null : rotate ? token : sql`coalesce(${drawing.shareToken}, ${token})`,
    })
    .where(eq(drawing.id, id))
    .returning(boardColumns);
  if (!board) throw new HttpError(404, 'not_found');
  return toMeta(board, 'owner');
}

/** What the page of a shared link shows before the board loads, or null for a dead link. */
export async function findShare(token: string): Promise<ShareInfo | null> {
  const db = await getDb();
  const [row] = await db
    .select({ id: drawing.id, title: drawing.title, mode: drawing.shareMode, owner: user.name })
    .from(drawing)
    .innerJoin(user, eq(user.id, drawing.ownerId))
    .where(sharedBy(token));
  if (!row) return null;
  return {
    id: row.id,
    title: row.title,
    role: row.mode === 'edit' ? 'edit' : 'view',
    ownerName: displayName(row.owner),
  };
}

/** Thumbnail of a shared board. `found` is false for a dead link, `picture` null when there is none to show. */
export async function findSharePicture(token: string): Promise<{ found: boolean; picture: Picture | null }> {
  const db = await getDb();
  const [row] = await db
    .select({ count: drawing.count, mime: thumb.mime, data: thumb.data })
    .from(drawing)
    .leftJoin(thumb, eq(thumb.drawingId, drawing.id))
    .where(sharedBy(token));
  if (!row) return { found: false, picture: null };
  // The last picture of an emptied board would show what was deleted.
  if (!row.count || !row.mime || !row.data) return { found: true, picture: null };
  return { found: true, picture: { mime: row.mime, data: new Uint8Array(row.data) } };
}
