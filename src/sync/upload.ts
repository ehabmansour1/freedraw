import { accountState, DEVICE, keyOf, refreshAccount, scopeOf, sessionEnded, type Account } from './account';
import { api, type Refusal } from './api';
import { tell } from './channel';
import { boardsIn, DeviceVault, getBoard, moveBoard, patchBoard, removeBoard } from './idb';
import { ifFree, inTurn } from './locks';
import { boardPath } from './pictures';
import { Remote, VANISHED, type Stopped } from './remote';
import { startOver } from './replica';
import { isPending, isUnsent, newPushId, type StoredBoard } from './slice';
import { sendThumb } from './thumbs';
import type { DrawingMeta, PatchRequest } from './types';

/** Brings boards to the server that are not open: closed too early, changed in the list, or drawn before signing in. */

const stopped = (why: Stopped | null): why is Refusal => why !== null && why !== VANISHED;

/** Everything that waits in one board of the account. False when it has to be tried again later. */
export async function uploadBoard(key: string): Promise<boolean> {
  // An open board sends its drawing itself; stars and the trash are not its business.
  const drawing = await ifFree(key, () => uploadDrawing(key));
  const rest = drawing === false ? false : await uploadTodo(key);
  tell({ type: 'list' });
  return rest;
}

async function uploadDrawing(key: string): Promise<boolean> {
  const board = await getBoard(key);
  if (!board || board.todo.deleted) return true;
  const vault = new DeviceVault(key);
  const remote = new Remote(vault, { id: board.id });
  const waits = isUnsent(board) || (await vault.uploads()).length > 0;
  const why = waits ? await remote.finish(false) : null;
  if (stopped(why)) {
    if (why.status === 401) sessionEnded();
    if (why.status !== 404) return false;
    // Deleted on another device, but there is work in it nobody has seen: it becomes a board again.
    await vault.update('all', startOver);
    if ((await remote.finish(false)) !== null) return false;
  }
  await uploadThumb(key, remote);
  return true;
}

async function uploadThumb(key: string, remote: Remote) {
  const rev = await sendThumb(key, remote.at);
  if (typeof rev === 'number') await patchBoard(key, (board) => (board ? { ...board, thumbRev: rev } : null));
}

async function uploadTodo(key: string): Promise<boolean> {
  const board = await getBoard(key);
  if (!board) return true;
  const { todo, starred, trashedAt } = board;
  if (!todo.starred && !todo.trashed && !todo.deleted) return true;
  const path = boardPath(board);
  if (board.remote) {
    const patch: PatchRequest = {
      ...(todo.starred && { starred }),
      // Only the trash can be emptied.
      ...((todo.trashed || todo.deleted) && { trashed: todo.deleted ? true : trashedAt !== null }),
    };
    const answer = await api<{ item: DrawingMeta }>('PATCH', path, { body: patch });
    if (!answer.ok && answer.status !== 404) return false;
    if (answer.ok && todo.deleted) {
      const gone = await api('DELETE', path);
      if (!gone.ok && gone.status !== 404) return false;
    }
  }
  if (todo.deleted) {
    await removeBoard(key);
    return true;
  }
  await patchBoard(key, (now) => {
    if (!now) return null;
    // Changed again while the request was on its way: then it stays to be done.
    const left = {
      ...(now.todo.starred && now.starred !== starred && { starred: true as const }),
      ...(now.todo.trashed && now.trashedAt !== trashedAt && { trashed: true as const }),
      ...(now.todo.deleted && { deleted: true as const }),
    };
    return { ...now, todo: left };
  });
  return true;
}

let all: Promise<boolean> | null = null;

/** Every board of the account that waits. False when some have to be tried again later. */
export function uploadAll(): Promise<boolean> {
  all ??= (async () => {
    const { account, expired } = accountState();
    if (!account || expired) return false;
    let done = true;
    for (const board of (await boardsIn(scopeOf(account))).filter(isPending)) done = (await uploadBoard(board.key)) && done;
    return done;
  })().finally(() => (all = null));
  return all;
}

/* -------------------------------------------------------------- guest boards */

let claiming: Promise<number> | null = null;

/**
 * After signing in: takes the boards drawn as a guest into the account. Each
 * one stays a guest board until the server has all of it, so an interrupted
 * move only has to be repeated. Returns how many moved.
 */
export function claimDeviceBoards(): Promise<number> {
  claiming ??= inTurn('claim', claimAll).finally(() => (claiming = null));
  return claiming;
}

async function claimAll(): Promise<number> {
  const { account, expired } = await refreshAccount();
  if (!account || expired) return 0;
  let moved = 0;
  for (const board of await boardsIn(DEVICE)) {
    const why = await claim(board, account);
    if (!stopped(why)) moved++;
    // No connection, signed out again, or the account is full: the others would fail too.
    else if (why.status !== 400) break;
  }
  tell({ type: 'list' });
  return moved;
}

async function claim(board: StoredBoard, account: Account): Promise<Stopped | null> {
  const vault = new DeviceVault(board.key);
  const target = await vault.update('all', (s) => {
    // An earlier try with another account left half of the board there. This account gets all of it.
    if (s.board.claim && s.board.claim.user !== account.id) startOver(s);
    if (s.board.claim?.user !== account.id) s.setBoard({ claim: { user: account.id, id: board.id } });
    return s.board.claim!.id;
  });
  if (!target) return VANISHED;

  let id = target;
  let why: Stopped | null;
  for (;;) {
    why = await new Remote(vault, { id }).finish(false);
    if (!stopped(why) || why.code !== 'conflict') break;
    // Somebody else has a board with this id, perhaps the same file under an earlier account.
    id = newPushId();
    await vault.update('all', (s) => {
      startOver(s);
      s.setBoard({ claim: { user: account.id, id } });
    });
  }
  if (why) return why;

  const { starred, trashedAt } = board;
  const to = { key: keyOf(scopeOf(account), id), scope: scopeOf(account), id };
  await moveBoard(board.key, { ...to, todo: { ...(starred && { starred }), ...(trashedAt !== null && { trashed: true }) } });
  tell({ type: 'moved', key: board.key, to });
  await uploadBoard(to.key);
  return null;
}
