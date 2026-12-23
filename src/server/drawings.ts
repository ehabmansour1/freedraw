import { and, desc, eq, isNotNull, isNull, sql, type SQL } from 'drizzle-orm';
import { normalizeSearch } from '@/engine/text';
import type { CreateRequest, DrawingMeta, PatchRequest, Role } from '@/sync/types';
import { boardColumns, openBoard, type Board, type Caller } from './access';
import { deleteBoard, emptyTrash } from './cleanup';
import { getDb } from './db';
import { HttpError } from './errors';
import { MAX_BOARDS, TRASH_TTL } from './limits';
import { drawing, user } from './schema';

/** Stars, the trash and the share link are the owner's business. */
export function toMeta(board: Board, role: Role): DrawingMeta {
  const mine = role === 'owner';
  return {
    id: board.id,
    title: board.title,
    rev: board.rev,
    starred: mine && board.starred,
    shareMode: board.shareMode,
    shareToken: mine ? board.shareToken : null,
    count: board.count,
    thumbRev: board.thumbRev,
    createdAt: board.createdAt,
    updatedAt: board.updatedAt,
    trashedAt: mine ? board.trashedAt : null,
  };
}

export type ListView = 'all' | 'starred' | 'trash';

const VIEW: Record<ListView, SQL | undefined> = {
  all: isNull(drawing.trashedAt),
  starred: and(isNull(drawing.trashedAt), eq(drawing.starred, true)),
  trash: isNotNull(drawing.trashedAt),
};

/**
 * Boards of one owner, newest change first. Every word of `query` has to appear
 * somewhere. Looking into the trash also throws away what has been there too
 * long, so no scheduled job is needed.
 */
export async function listBoards(userId: string, view: ListView, query: string): Promise<DrawingMeta[]> {
  const db = await getDb();
  const words = normalizeSearch(query.slice(0, 200)).split(' ').filter(Boolean).slice(0, 8);
  const boards = await db
    .select(boardColumns)
    .from(drawing)
    .where(
      and(
        eq(drawing.ownerId, userId),
        VIEW[view],
        ...words.map((word) => sql`instr(${drawing.titleKey} || ' ' || ${drawing.search}, ${word}) > 0`),
      ),
    )
    .orderBy(desc(drawing.updatedAt));
  const oldest = Date.now() - TRASH_TTL;
  const kept = boards.filter((board) => board.trashedAt === null || board.trashedAt > oldest);
  if (kept.length < boards.length) await emptyTrash(userId, oldest);
  return kept.map((board) => toMeta(board, 'owner'));
}

/** The browser makes the id, so repeating a request whose answer got lost is harmless. */
export async function createBoard(userId: string, input: CreateRequest): Promise<DrawingMeta> {
  const db = await getDb();
  const now = Date.now();
  const [, [board], [account]] = await db.batch([
    // The session may come from the cookie cache, so the account is checked here once more.
    db.run(sql`
      insert into ${drawing} (id, owner_id, title, title_key, settings, created_at, updated_at, snapshot_at)
      select ${input.id}, ${userId}, ${input.title}, ${normalizeSearch(input.title)},
        ${JSON.stringify(input.settings)}, ${now}, ${now}, ${now}
      where exists (select 1 from ${user} where id = ${userId})
        and (select count(*) from ${drawing} where owner_id = ${userId}) < ${MAX_BOARDS}
      on conflict (id) do nothing`),
    db.select(boardColumns).from(drawing).where(eq(drawing.id, input.id)),
    db.select({ id: user.id }).from(user).where(eq(user.id, userId)),
  ]);
  if (!account) throw new HttpError(401, 'unauthorized');
  if (!board) throw new HttpError(413, 'limit');
  if (board.ownerId !== userId) throw new HttpError(409, 'conflict');
  return toMeta(board, 'owner');
}

/** Anyone who can edit may rename; stars and the trash belong to the owner. */
export async function patchBoard(id: string, who: Caller, patch: PatchRequest): Promise<DrawingMeta> {
  const ownerOnly = patch.starred !== undefined || patch.trashed !== undefined;
  const { board, role } = await openBoard(id, who, ownerOnly ? 'owner' : 'edit');
  const now = Date.now();
  const change = {
    ...(patch.title !== undefined && {
      title: patch.title,
      titleKey: normalizeSearch(patch.title),
      updatedAt: now,
    }),
    ...(patch.starred !== undefined && { starred: patch.starred }),
    ...(patch.trashed !== undefined && { trashedAt: patch.trashed ? (board.trashedAt ?? now) : null }),
  };
  if (!Object.keys(change).length) return toMeta(board, role);
  const db = await getDb();
  const [updated] = await db.update(drawing).set(change).where(eq(drawing.id, id)).returning(boardColumns);
  if (!updated) throw new HttpError(404, 'not_found');
  return toMeta(updated, role);
}

export async function removeBoard(id: string, who: Caller): Promise<void> {
  const { board } = await openBoard(id, who, 'owner');
  if (board.trashedAt === null) throw new HttpError(409, 'not_trashed');
  await deleteBoard(id);
}
