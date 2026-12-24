import type { Editor } from '@/editor/store';
import { accountState, DEVICE, keyOf, linkScope, refreshAccount, scopeOf, sessionEnded } from './account';
import { eitherSignal, type Refusal } from './api';
import { DeviceVault, getBoard, insertBoard, NewerSchemaError, removeBoard } from './idb';
import { inTurn } from './locks';
import { Remote } from './remote';
import { fuller, isLoaded, newBoard, Slice, type StoredBoard } from './slice';
import type { DeviceState } from './status';
import { MemoryVault, StorageError, type Vault } from './vault';

/** Finds a board: on this device first, otherwise on the server. */

/**
 * missing: deleted, or not for this person.
 * signed_out: not on this device, and nobody is signed in who could own it.
 * offline: never opened on this device, and there is no connection.
 * newer: a newer version of the app has stored it.
 */
export type Problem = 'missing' | 'signed_out' | 'offline' | 'newer' | 'server';

export class BoardProblem extends Error {
  constructor(readonly problem: Problem) {
    super(problem);
  }
}

export interface Place {
  board: StoredBoard;
  vault: Vault;
  device: DeviceState;
}

export interface Wanted {
  boardId: string;
  shareToken?: string;
  /** Leave no traces on this device, for boards inside other sites. */
  memory?: boolean;
  /** Aborted when nobody waits for the board any more. Opening it then fails with the reason of the signal. */
  signal?: AbortSignal;
}

/** Boards this browser could not store. They live as long as the page. */
const homeless = new Map<string, MemoryVault>();
export const keepInMemory = (vault: MemoryVault) => void homeless.set(vault.key, vault);
/** The device has it now. */
export const nowStored = (key: string) => void homeless.delete(key);

export async function findPlace(o: Wanted): Promise<Place> {
  const kept = keysOf(o).map((key) => homeless.get(key)).find((vault) => vault);
  if (kept) return { board: kept.content.slice.board, vault: kept, device: 'lost' };
  if (o.memory) return fetchBoard(o, linkScope(o.shareToken ?? ''), 'memory');

  try {
    const here = await onDevice(o);
    if (here && isLoaded(here)) return { board: here, vault: new DeviceVault(here.key), device: 'ok' };
    return await fetchOnce(o, here?.scope ?? (await remoteScope(o)));
  } catch (error) {
    if (error instanceof NewerSchemaError) throw new BoardProblem('newer');
    if (!(error instanceof StorageError)) throw error;
    return { ...(await fetchBoard(o, await remoteScope(o), 'memory')), device: 'lost' };
  }
}

/** Where this device can have the board: in the account, or among the boards of guests. */
function keysOf({ boardId, shareToken }: Wanted): string[] {
  if (shareToken) return [keyOf(linkScope(shareToken), boardId)];
  const { account } = accountState();
  return [...new Set([scopeOf(account), DEVICE])].map((scope) => keyOf(scope, boardId));
}

export async function onDevice(o: Wanted): Promise<StoredBoard | undefined> {
  const [own, guest] = await Promise.all(keysOf(o).map(getBoard));
  return fuller(own, guest);
}

async function remoteScope({ shareToken }: Wanted): Promise<string> {
  if (shareToken) return linkScope(shareToken);
  const { account, expired } = accountState();
  if (account && !expired) return scopeOf(account);
  // Perhaps signed in on another page a moment ago.
  const now = await refreshAccount();
  if (!now.account || now.expired) throw new BoardProblem('signed_out');
  return scopeOf(now.account);
}

/** A page that fell asleep in the middle of an opening must not keep the others waiting for ever. */
const PATIENCE = 20_000;

/** One page at a time fetches a board to this device. The others wait and then find it here. */
async function fetchOnce(o: Wanted, scope: string): Promise<Place> {
  const work = () => fetchBoard(o, scope, 'device');
  const patience = AbortSignal.timeout(PATIENCE);
  try {
    return await inTurn(`${keyOf(scope, o.boardId)}:open`, work, o.signal ? eitherSignal(o.signal, patience) : patience);
  } catch (error) {
    if (error !== patience.reason || !patience.aborted) throw error;
    return work();
  }
}

async function fetchBoard({ boardId, shareToken, signal }: Wanted, scope: string, where: 'device' | 'memory'): Promise<Place> {
  const key = keyOf(scope, boardId);
  const here = where === 'device' ? await getBoard(key) : undefined;
  if (here && isLoaded(here)) return { board: here, vault: new DeviceVault(key), device: 'ok' };
  const blank = newBoard(scope, boardId, { remote: true, role: 'view' });
  if (where === 'device' && !here) await insertBoard(blank, [], []);
  const vault: Vault = where === 'device' ? new DeviceVault(key) : MemoryVault.of(blank);
  const { link } = new Remote(vault, { id: boardId, token: shareToken }, signal);
  for (;;) {
    const round = await link.round(true);
    signal?.throwIfAborted();
    if (round.kind === 'gone') throw new BoardProblem('missing');
    if (round.kind === 'refused') {
      if (round.again) continue;
      const problem = problemOf(round.refusal);
      if (problem === 'missing' && where === 'device') await removeBoard(key);
      throw new BoardProblem(problem);
    }
    if (round.kind === 'idle' || !round.more) break;
    // Our answer came too late because somebody else fetched it, and by now they may have all of it.
    if (!round.answer && (await vault.update([], (s) => isLoaded(s.board)))) break;
  }
  const board = await vault.update([], (s) => s.board);
  if (!board) throw new BoardProblem('missing');
  return { board, vault, device: 'ok' };
}

export function problemOf({ status }: Refusal): Problem {
  if (status === 0) return 'offline';
  if (status === 404) return 'missing';
  if (status !== 401) return 'server';
  sessionEnded();
  return 'signed_out';
}

/** The drawing on the screen as rows, for the moment when the device takes nothing more. */
export function rowsFromEditor(editor: Editor, board: StoredBoard): Slice {
  const { base, title, settings } = editor.getState();
  const rows = new Slice({ ...board, title, settings, sending: null, count: 0, unsent: 0 }, new Map(), new Map());
  for (const el of Object.values(base)) {
    rows.setPending(el.id, { base: null, sent: null, refused: null });
    rows.setEl(el);
  }
  return rows;
}
