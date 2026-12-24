'use client';

import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { DEFAULT_SETTINGS } from '@/editor/store';
import { normalizeSearch, textDir } from '@/engine/text';
import type { El, FileData, Lang, Scene } from '@/engine/types';
import { accountState, DEVICE, forgetAccount, linkScope, refreshAccount, scopeOf, useAccount } from './account';
import { tell } from './channel';
import { boardsIn, DeviceVault, insertBoard, linkedBoards, patchBoard, removeBoard } from './idb';
import { EMPTY_LIST, listState, readDevice, refreshList, search, watchList, type ListState } from './list';
import { boardPath } from './pictures';
import { BoardProblem, keepInMemory, onDevice } from './places';
import { commitEdits } from './replica';
import { loadScene, readScene } from './scene';
import { isPending, isUnsent, newBoard, newPushId, type StoredBoard } from './slice';
import { storeThumb } from './thumbs';
import { uploadBoard } from './upload';
import { MemoryVault, StorageError } from './vault';
import { zip } from './zip';

export { loadScene } from './scene';
export { claimDeviceBoards } from './upload';
export { TRASH_DAYS } from './list';

/** All boards of this person: local first, merged with the account when signed in and online. */
export interface BoardItem {
  id: string;
  title: string;
  /** Visible elements. */
  count: number;
  updatedAt: number;
  createdAt: number;
  starred: boolean;
  trashedAt: number | null;
  shareMode: 'off' | 'view' | 'edit';
  shareToken: string | null;
  /** Address of a small picture. */
  thumb: string | null;
  /** device: drawn without an account and not moved to one yet. */
  place: 'device' | 'account';
  /** The server does not have the latest state. */
  pending: boolean;
}

export interface BoardQuery {
  view: 'all' | 'starred' | 'trash';
  q: string;
}

export function useBoards({ view, q }: BoardQuery): { items: BoardItem[]; loading: boolean; error: boolean } {
  const state = useSyncExternalStore(watchList, listState, () => EMPTY_LIST);
  const { account, expired } = useAccount();
  useEffect(() => search(q), [q]);
  const items = useMemo(() => select(state, { view, q }), [state, view, q]);
  const waiting = account !== null && !expired && state.server === 'unknown' && state.boards.length === 0;
  return { items, loading: !state.ready || waiting, error: state.server === 'failed' };
}

/** Boards of a view that contain every word, newest change first. */
export function select(state: ListState, { view, q }: BoardQuery): BoardItem[] {
  const words = normalizeSearch(q).split(' ').filter(Boolean);
  const fits = (b: StoredBoard) => {
    if (view === 'trash' ? b.trashedAt === null : b.trashedAt !== null) return false;
    if (view === 'starred' && !b.starred) return false;
    if (!words.length) return true;
    const text = `${normalizeSearch(b.title)} ${state.texts.get(b.key) ?? ''}`;
    return words.every((word) => text.includes(word)) || (state.found.q === q && state.found.ids.has(b.id));
  };
  return state.boards.filter(fits).map((b) => toItem(b, state)).sort((a, b) => b.updatedAt - a.updatedAt);
}

function toItem(b: StoredBoard, { pictures }: ListState): BoardItem {
  const { id, title, createdAt, starred, trashedAt, shareMode, shareToken, listed, thumbRev } = b;
  const newer = listed !== null && listed.rev > b.since;
  const own = pictures.get(b.key);
  // The picture on this device is right as long as nobody else sent a later one.
  const local = own && (own.rev === null || own.rev === thumbRev || !thumbRev);
  const count = newer ? listed.count : b.count;
  const picture = local ? own.url : thumbRev ? `${boardPath(b)}/thumb?v=${thumbRev}` : null;
  return {
    id, title, createdAt, starred, trashedAt, shareMode, shareToken, count,
    updatedAt: Math.max(b.updatedAt, listed?.updatedAt ?? 0),
    // Nobody draws a picture of an emptied board, so the last one still shows what was there.
    thumb: count ? picture : null,
    place: b.scope === DEVICE ? 'device' : 'account',
    pending: b.scope !== DEVICE && isPending(b),
  };
}

/* ------------------------------------------------------------------ actions */

async function locate(id: string): Promise<StoredBoard> {
  const board = await onDevice({ boardId: id });
  if (!board) throw new BoardProblem('missing');
  return board;
}

/** Sends in the background; what does not get through is sent the next time the list is opened. */
const upload = ({ key, scope }: StoredBoard) => {
  if (scope !== DEVICE) void uploadBoard(key).catch(() => undefined);
};

/** Makes a board, with a copy of the scene in it, and returns its id. */
export async function createBoard(o: { title?: string; lang?: Lang; scene?: Scene } = {}): Promise<string> {
  const { scene } = o;
  const settings = scene?.settings ?? { ...DEFAULT_SETTINGS, baseLang: o.lang ?? DEFAULT_SETTINGS.baseLang };
  const els = scene?.elements.filter((el) => !el.deleted) ?? [];
  const { account } = accountState();
  const id = newPushId();
  const title = o.title ?? scene?.title ?? '';
  const board = newBoard(scopeOf(account), id, { title, settings, count: els.length, unsent: els.length });
  const files = Object.values(scene?.files ?? {});
  try {
    await insertBoard(board, els, files);
  } catch (error) {
    if (!(error instanceof StorageError)) throw error;
    await holdInMemory(board, els, files);
    return id;
  }
  if (scene && els.length) await storeThumb(board.key, { ...scene, title }).catch(() => undefined);
  tell({ type: 'list' });
  if (scene) upload(board);
  return id;
}

/** Without storage the board still opens on this page, which then warns about it. */
async function holdInMemory(board: StoredBoard, els: El[], files: FileData[]) {
  const vault = MemoryVault.of({ ...board, count: 0, unsent: 0 });
  await vault.update('all', (s) => {
    for (const el of els) {
      s.setPending(el.id, { base: null, sent: null, refused: null });
      s.setEl(el);
    }
  });
  await vault.addFiles(files, true);
  keepInMemory(vault);
}

export async function renameBoard(id: string, title: string): Promise<void> {
  const board = await locate(id);
  await new DeviceVault(board.key).update([], (s) => {
    commitEdits(s, [], { title: { to: title.trim(), seen: s.board.title } }, Date.now());
  });
  tell({ type: 'changed', key: board.key, changed: { ids: [], meta: true } });
  upload(board);
}

async function patch(id: string, change: Partial<StoredBoard>, todo: StoredBoard['todo']) {
  const { key } = await locate(id);
  // A guest board has nobody to tell.
  const next = await patchBoard(key, (b) => (b ? { ...b, ...change, todo: b.scope === DEVICE ? {} : { ...b.todo, ...todo } } : null));
  await readDevice();
  tell({ type: 'list' });
  if (next) upload(next);
}

export const starBoard = (id: string, starred: boolean) => patch(id, { starred }, { starred: true });
export const trashBoard = (id: string) => patch(id, { trashedAt: Date.now() }, { trashed: true });
export const restoreBoard = (id: string) => patch(id, { trashedAt: null }, { trashed: true });

/** For good. It disappears here at once and on the server as soon as possible. */
export async function deleteBoard(id: string): Promise<void> {
  const board = await locate(id);
  if (board.scope !== DEVICE) return patch(id, {}, { deleted: true });
  await removeBoard(board.key);
  await readDevice();
  tell({ type: 'list' });
}

export async function duplicateBoard(id: string): Promise<string> {
  const scene = await loadScene(id);
  if (!scene) throw new BoardProblem('offline');
  return createBoard({ title: copyTitle(scene.title), scene });
}

/** The addition is in the language of the title, whatever language the page has. */
export const copyTitle = (title: string) =>
  title && (textDir(title, 'ar') === 'rtl' ? `${title} (نسخة)` : `${title} (copy)`);

export interface AllBoards {
  /** null when not a single board could be read. */
  file: Blob | null;
  /** Titles, perhaps empty ones, of boards that are not in the file or not completely. */
  missing: string[];
  /** False when the account could not be asked, so there may be boards this device knows nothing about. */
  listKnown: boolean;
}

/** Every board outside the trash as .freedraw files in one ZIP, as far as they can be had now. */
export async function exportAll(): Promise<AllBoards> {
  // On a device that has only just signed in, nobody may have asked yet whose boards these are.
  if (!accountState().account) await refreshAccount();
  const [{ exportFile, fileName }, listKnown] = await Promise.all([import('@/export'), refreshList()]);
  const names = new Set<string>();
  const entries = [];
  const missing: string[] = [];
  for (const board of listState().boards) {
    if (board.trashedAt !== null) continue;
    // One board that cannot be read must not keep the others from being saved.
    const found = await readScene(board.id).catch(() => null);
    if (!found?.whole) missing.push(board.title);
    if (!found) continue;
    const { scene } = found;
    const file = exportFile(scene);
    entries.push({
      name: unique(fileName(scene.title || 'لوحة', file.type), names),
      data: new Uint8Array(await file.arrayBuffer()),
      at: new Date(Math.max(board.updatedAt, board.listed?.updatedAt ?? 0)),
    });
  }
  return { file: entries.length ? await zip(entries) : null, missing, listKnown };
}

function unique(name: string, taken: Set<string>): string {
  const dot = name.lastIndexOf('.');
  let next = name;
  for (let n = 2; taken.has(next.toLowerCase()); n++) next = `${name.slice(0, dot)} (${n})${name.slice(dot)}`;
  taken.add(next.toLowerCase());
  return next;
}

/** What somebody drew here without an account, newest first: whoever signs in is asked whether it is theirs. */
export async function deviceBoards(): Promise<{ id: string; title: string }[]> {
  // Without storage there are none.
  const boards = await boardsIn(DEVICE).catch(() => []);
  return boards
    .filter((b) => b.count > 0 && b.trashedAt === null)
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .map(({ id, title }) => ({ id, title }));
}

export interface UnsentWork {
  id: string;
  title: string;
  /** Elements that never reached the board. */
  count: number;
  /** Makes a board of one's own from everything that is here and returns its id. */
  save(): Promise<string>;
}

/** What a guest drew behind a link that no longer opens, or null when the board has all of it. */
export async function unsentGuestWork(token: string): Promise<UnsentWork | null> {
  const board = (await linkedBoards().catch(() => [])).find((b) => b.scope === linkScope(token) && b.unsent > 0);
  if (!board) return null;
  const { key, id, title, unsent: count } = board;
  const save = async () => {
    const scene = await loadScene(id, token);
    if (!scene) throw new BoardProblem('missing');
    const copy = await createBoard({ scene });
    // Where the device could not store the copy, the old rows are still the only ones that last.
    if (await locate(copy).catch(() => null)) await removeBoard(key);
    return copy;
  };
  return { id, title, count, save };
}

/**
 * After signing out: takes the boards of the account off this device. One with
 * work the server does not have stays, hidden, and is uploaded when the same
 * person signs in here again. `all` also drops those, for a deleted account.
 */
export async function forgetAccountBoards(o: { all?: boolean } = {}): Promise<void> {
  const { account } = accountState();
  const own = account ? await boardsIn(scopeOf(account)) : [];
  for (const board of [...own, ...(await linkedBoards())]) {
    const waits = isUnsent(board) || (await new DeviceVault(board.key).uploads()).length > 0;
    if (!waits || (o.all && own.includes(board))) await removeBoard(board.key);
  }
  forgetAccount();
  tell({ type: 'list' });
}
