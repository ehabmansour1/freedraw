import type { Editor } from '@/editor/store';
import { accountState, DEVICE, keyOf, linkScope, refreshAccount, scopeOf, sessionEnded } from './account';
import type { Refusal } from './api';
import { DeviceVault, getBoard, insertBoard, NewerSchemaError, removeBoard } from './idb';
import { Remote } from './remote';
import { isLoaded, newBoard, Slice, type StoredBoard } from './slice';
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
}

/** New boards this browser could not store. They live as long as the page. */
const homeless = new Map<string, MemoryVault>();
export const keepInMemory = (vault: MemoryVault, id: string) => void homeless.set(id, vault);
/** The device has it now. */
export const nowStored = (id: string) => void homeless.delete(id);

export async function findPlace(o: Wanted): Promise<Place> {
  const kept = homeless.get(o.boardId);
  if (kept) return { board: kept.content.slice.board, vault: kept, device: 'lost' };
  if (o.memory) return fetchBoard(o, linkScope(o.shareToken ?? ''), 'memory');

  try {
    const here = await onDevice(o);
    if (here && isLoaded(here)) return { board: here, vault: new DeviceVault(here.key), device: 'ok' };
    return await fetchBoard(o, here?.scope ?? (await remoteScope(o)), 'device');
  } catch (error) {
    if (error instanceof NewerSchemaError) throw new BoardProblem('newer');
    if (!(error instanceof StorageError)) throw error;
    return { ...(await fetchBoard(o, await remoteScope(o), 'memory')), device: 'lost' };
  }
}

/** Boards of the account come first; a guest board of the same id may still be on its way there. */
async function onDevice({ boardId, shareToken }: Wanted): Promise<StoredBoard | undefined> {
  if (shareToken) return getBoard(keyOf(linkScope(shareToken), boardId));
  const { account } = accountState();
  const own = account && (await getBoard(keyOf(scopeOf(account), boardId)));
  return own ?? getBoard(keyOf(DEVICE, boardId));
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

async function fetchBoard({ boardId, shareToken }: Wanted, scope: string, where: 'device' | 'memory'): Promise<Place> {
  const key = keyOf(scope, boardId);
  const blank = newBoard(scope, boardId, { remote: true, role: 'view' });
  if (where === 'device' && !(await getBoard(key))) await insertBoard(blank, [], []);
  const vault: Vault = where === 'device' ? new DeviceVault(key) : MemoryVault.of(blank);
  const { link } = new Remote(vault, { id: boardId, token: shareToken });
  for (;;) {
    const round = await link.round(true);
    if (round.kind === 'gone') throw new BoardProblem('missing');
    if (round.kind === 'refused') {
      const problem = problemOf(round.refusal);
      if (problem === 'missing' && where === 'device') await removeBoard(key);
      throw new BoardProblem(problem);
    }
    if (round.kind === 'idle' || !round.more) break;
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
