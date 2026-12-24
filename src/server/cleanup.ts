import { and, eq, inArray, lte, type SQL } from 'drizzle-orm';
import { disconnectAll } from './connections';
import { getDb } from './db';
import { drawing, element, file, passkey, presence, receipt, recovery, thumb, version } from './schema';

/**
 * Deletes boards with everything that belongs to them. The foreign keys cascade
 * too, but a remote database may be running with them switched off.
 */
async function deleteBoards(which: SQL | undefined): Promise<void> {
  const db = await getDb();
  const ids = db.select({ id: drawing.id }).from(drawing).where(which);
  await db.batch([
    db.delete(element).where(inArray(element.drawingId, ids)),
    db.delete(file).where(inArray(file.drawingId, ids)),
    db.delete(thumb).where(inArray(thumb.drawingId, ids)),
    db.delete(version).where(inArray(version.drawingId, ids)),
    db.delete(presence).where(inArray(presence.drawingId, ids)),
    db.delete(receipt).where(inArray(receipt.drawingId, ids)),
    db.delete(drawing).where(which),
  ]);
}

export const deleteBoard = (id: string) => deleteBoards(eq(drawing.id, id));

/** Boards one person threw away before a moment. */
export const emptyTrash = (userId: string, before: number) => deleteBoards(and(eq(drawing.ownerId, userId), lte(drawing.trashedAt, before)));

/** Everything an account owns, before Better Auth deletes the account itself. */
export async function deleteBoardsOf(userId: string): Promise<void> {
  await disconnectAll(userId);
  await deleteBoards(eq(drawing.ownerId, userId));
  const db = await getDb();
  await db.batch([
    db.delete(passkey).where(eq(passkey.userId, userId)),
    db.delete(recovery).where(eq(recovery.userId, userId)),
  ]);
}
