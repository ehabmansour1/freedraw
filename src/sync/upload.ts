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
  const send = () => uploadDrawing(key);
  let drawing = await ifFree(key, send);
  // The page that was just left may still be sending, and work that arrives after the trash would bring the board back.
  if (drawing === null && (await getBoard(key))?.todo.trashed) {
    drawing = await inTurn(key, send, AbortSignal.timeout(15_000)).catch(() => null);
  }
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
    await sendAfresh(vault);
    if ((await remote.finish(false)) !== null) return false;
  }
  await uploadThumb(key, remote);
  return true;
}

/** The server has nothing of this board, or another one has the id: drawing and pictures all wait again. */
async function sendAfresh(vault: DeviceVault, claim?: StoredBoard['claim']) {
  await vault.resendFiles();
  await vault.update('all', (s) => {
    startOver(s);
    if (claim) s.setBoard({ claim });
  });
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
 * Takes the boards drawn as a guest into the account that has just signed in,
 * when they are the same person's. Each one stays a guest board until the
 * server has all of it, so an interrupted move only has to go on. Returns how
 * many moved.
 */
export function claimDeviceBoards(): Promise<number> {
  claiming ??= inTurn('claim', claimAll).finally(() => (claiming = null));
  return claiming;
}

async function claimAll(): Promise<number> {
  const { account, expired } = await refreshAccount();
  if (!account || expired) return 0;
  // All of them first: a page that closes after the first board must not forget the others.
  for (const board of await boardsIn(DEVICE)) await markForMove(board, account);
  return moveMarked(account);
}

const isMovingTo = (account: Account) => (b: StoredBoard) => b.scope === DEVICE && b.claim?.user === account.id;

/** Goes on with a move to this very account that was interrupted. Boards nobody has claimed stay where they are. */
export async function resumeMove(): Promise<void> {
  const { account, expired } = accountState();
  if (!account || expired || !(await boardsIn(DEVICE)).some(isMovingTo(account))) return;
  await inTurn('claim', () => moveMarked(account));
}

async function markForMove(board: StoredBoard, account: Account) {
  if (isMovingTo(account)(board)) return;
  const vault = new DeviceVault(board.key);
  const claim = { user: account.id, id: board.id };
  // An earlier try with another account left half of the board there. This account gets all of it.
  if (board.claim) await sendAfresh(vault, claim);
  else await vault.update([], (s) => s.setBoard({ claim }));
}

async function moveMarked(account: Account): Promise<number> {
  let moved = 0;
  for (const board of (await boardsIn(DEVICE)).filter(isMovingTo(account))) {
    const why = await move(board, account);
    if (!stopped(why)) moved++;
    // No connection, signed out again, or the account is full: the others would fail too.
    else if (why.status !== 400) break;
  }
  tell({ type: 'list' });
  return moved;
}

async function move(board: StoredBoard, account: Account): Promise<Stopped | null> {
  const vault = new DeviceVault(board.key);
  let id = board.claim?.id ?? board.id;
  let why: Stopped | null;
  for (;;) {
    why = await new Remote(vault, { id }).finish(false);
    if (!stopped(why) || why.code !== 'conflict') break;
    // Somebody else has a board with this id, perhaps the same file under an earlier account.
    id = newPushId();
    await sendAfresh(vault, { user: account.id, id });
  }
  if (why) return why;

  const { starred, trashedAt } = board;
  const to = { key: keyOf(scopeOf(account), id), scope: scopeOf(account), id };
  await moveBoard(board.key, { ...to, todo: { ...(starred && { starred }), ...(trashedAt !== null && { trashed: true }) } });
  tell({ type: 'moved', key: board.key, to });
  await uploadBoard(to.key);
  return null;
}
