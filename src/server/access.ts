import { and, eq, isNull, ne, or, type SQL } from 'drizzle-orm';
import type { Role } from '@/sync/types';
import { getAuth } from './auth';
import { getDb } from './db';
import { HttpError } from './errors';
import { drawing } from './schema';

/**
 * The only place that decides who may open a board: its owner through the
 * session, or anyone holding the token of an active share.
 */

export interface Caller {
  userId: string | null;
  /** From the x-share-token header. */
  token: string | null;
}

const TOKEN = /^[A-Za-z0-9_-]{20,64}$/;
const SESSION_COOKIE = 'session_token=';

/** Who is asking. `cookies` renew the session cache and belong on the response. */
export async function identify(headers: Headers, fresh = false): Promise<{ who: Caller; cookies: string[] }> {
  const header = headers.get('x-share-token');
  const token = header && TOKEN.test(header) ? header : null;
  if (!headers.get('cookie')?.includes(SESSION_COOKIE)) return { who: { userId: null, token }, cookies: [] };
  const auth = await getAuth();
  const found = await auth.api.getSession({ headers, query: { disableCookieCache: fresh }, returnHeaders: true });
  return { who: { userId: found.response?.user.id ?? null, token }, cookies: found.headers.getSetCookie() };
}

export function requireUser(who: Caller): string {
  if (!who.userId) throw new HttpError(401, 'unauthorized');
  return who.userId;
}

/** Condition on `drawing`: the board with this id, if the caller may open it. */
export function reachable(id: string, who: Caller): SQL | undefined {
  const ways = [];
  if (who.userId) ways.push(eq(drawing.ownerId, who.userId));
  if (who.token) ways.push(sharedBy(who.token));
  // Saying "sign in" depends on the caller alone, so it reveals nothing about the board.
  if (!ways.length) throw new HttpError(401, 'unauthorized');
  return and(eq(drawing.id, id), or(...ways));
}

/** Condition on `drawing`: shared with this token now. The trash closes every link. */
export const sharedBy = (token: string) =>
  and(eq(drawing.shareToken, token), ne(drawing.shareMode, 'off'), isNull(drawing.trashedAt));

/** Role on a board that `reachable` let through. */
export function roleOf(board: { ownerId: string; shareMode: string }, who: Caller): Role {
  if (who.userId && board.ownerId === who.userId) return 'owner';
  return board.shareMode === 'edit' ? 'edit' : 'view';
}

const RANK: Record<Role, number> = { view: 0, edit: 1, owner: 2 };

export function requireRole(role: Role, needed: Role): void {
  if (RANK[role] < RANK[needed]) throw new HttpError(403, 'read_only');
}

/** Every column but the search text, which is long and only matters to the search box. */
/** Browsers cannot use such a name, see validate.ts. */
export const isAiClient = (client: string) => client.startsWith('ai-');

export const boardColumns = {
  id: drawing.id,
  ownerId: drawing.ownerId,
  title: drawing.title,
  settings: drawing.settings,
  rev: drawing.rev,
  purgedRev: drawing.purgedRev,
  personRev: drawing.personRev,
  starred: drawing.starred,
  shareMode: drawing.shareMode,
  shareToken: drawing.shareToken,
  count: drawing.count,
  thumbRev: drawing.thumbRev,
  createdAt: drawing.createdAt,
  updatedAt: drawing.updatedAt,
  trashedAt: drawing.trashedAt,
  snapshotAt: drawing.snapshotAt,
};

export type Board = Awaited<ReturnType<typeof findBoard>>;

async function findBoard(id: string, who: Caller) {
  const db = await getDb();
  const [board] = await db.select(boardColumns).from(drawing).where(reachable(id, who));
  // An unknown board and a forbidden one must look the same.
  if (!board) throw new HttpError(404, 'not_found');
  return board;
}

/** Opens a board for a caller, or ends the request. */
export async function openBoard(id: string, who: Caller, needed: Role = 'view'): Promise<{ board: Board; role: Role }> {
  const board = await findBoard(id, who);
  const role = roleOf(board, who);
  requireRole(role, needed);
  return { board, role };
}
