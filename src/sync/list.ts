import { normalizeSearch } from '@/engine/text';
import { elementText } from '@/server/element-text';
import { accountState, DEVICE, onAccountChange, scopeOf, sessionEnded } from './account';
import { api } from './api';
import { listen, type Message } from './channel';
import { boardsIn, elementsOf, getBoard, getThumb, patchBoards, removeBoard } from './idb';
import { retryDelay } from './pace';
import { boardPath } from './pictures';
import { drawLateThumbs } from './scene';
import { fuller, isLoaded, isPending, isUnsent, newBoard, type StoredBoard } from './slice';
import type { DrawingMeta } from './types';
import { resumeMove, uploadAll } from './upload';

/** The list of boards as the page sees it: from this device at once, then together with the server. */

export interface ListState {
  boards: readonly StoredBoard[];
  /** Object URLs of pictures drawn on this device, by board key. */
  pictures: ReadonlyMap<string, { url: string; rev: number | null }>;
  /** Searchable words, by board key. */
  texts: ReadonlyMap<string, string>;
  /** Boards the server found for a search, including those this device never opened. */
  found: { q: string; ids: ReadonlySet<string> };
  /** This device has been read. */
  ready: boolean;
  server: 'unknown' | 'ok' | 'failed';
}

export const EMPTY_LIST: ListState = {
  boards: [], pictures: new Map(), texts: new Map(), found: { q: '', ids: new Set() }, ready: false, server: 'unknown',
};

const DAY = 24 * 60 * 60_000;
export const TRASH_DAYS = 30;
/** Coming back to the page asks the server again, but not at every glance. */
const FRESH = 10_000;

let state = EMPTY_LIST;
const listeners = new Set<() => void>();

const change = (patch: Partial<ListState>) => {
  state = { ...state, ...patch };
  listeners.forEach((fn) => fn());
};
export const listState = () => state;

/* ------------------------------------------------------------- this device */

let reading: Promise<void> | null = null;
let readAgain = false;

/** Reads the records again. Several requests at once become one. */
export function readDevice(): Promise<void> {
  if (reading) {
    readAgain = true;
    return reading;
  }
  reading = (async () => {
    do {
      readAgain = false;
      await read();
    } while (readAgain);
  })().finally(() => (reading = null));
  return reading;
}

async function read() {
  const { account } = accountState();
  try {
    const guest = await boardsIn(DEVICE);
    const old = guest.filter((b) => b.trashedAt !== null && b.trashedAt < Date.now() - TRASH_DAYS * DAY);
    await Promise.all(old.map((b) => removeBoard(b.key)));
    const own = account ? await boardsIn(scopeOf(account)) : [];
    const boards = together(own, guest.filter((b) => !old.includes(b))).filter((b) => !b.todo.deleted);
    change({ boards, pictures: await readPictures(boards), ready: true });
  } catch {
    // No storage in this browser: there are no boards to show either.
    change({ boards: [], ready: true });
  }
  if (state.found.q) void readTexts();
}

/** A guest board that is moving to the account is here twice until the move is over. The list shows it once. */
export function together(own: StoredBoard[], guest: StoredBoard[]): StoredBoard[] {
  const moving = new Map(guest.map((b) => [b.claim?.id ?? b.id, b]));
  const twice = own.filter((b) => moving.has(b.id));
  const hidden = new Set(twice.map((b) => (fuller(b, moving.get(b.id)) === b ? moving.get(b.id) : b)));
  return [...own, ...guest].filter((b) => !hidden.has(b));
}

async function readPictures(boards: StoredBoard[]): Promise<ListState['pictures']> {
  const next = new Map<string, { url: string; rev: number | null }>();
  for (const { key } of boards) {
    const known = state.pictures.get(key);
    if (known) next.set(key, known);
    else if (!without.has(key)) {
      const thumb = await getThumb(key);
      if (thumb) next.set(key, { url: URL.createObjectURL(new Blob([thumb.bytes], { type: thumb.mime })), rev: thumb.rev });
      else without.add(key);
    }
  }
  for (const [key, { url }] of state.pictures) if (next.get(key)?.url !== url) URL.revokeObjectURL(url);
  return next;
}
/** Boards known to have no picture here, so that they are not looked up at every change. */
const without = new Set<string>();

function forgetPicture(key: string) {
  without.delete(key);
  const old = state.pictures.get(key);
  if (!old) return;
  const pictures = new Map(state.pictures);
  pictures.delete(key);
  URL.revokeObjectURL(old.url);
  state = { ...state, pictures };
}

/* -------------------------------------------------------------- the server */

let asked = 0;
let failures = 0;
let timer: ReturnType<typeof setTimeout> | undefined;

/** Brings the list up to date with the account. False when it cannot be had; a guest has only what is here. */
export async function refreshList(): Promise<boolean> {
  const { account, expired } = accountState();
  if (!account || expired) {
    await readDevice();
    return !account;
  }
  asked = Date.now();
  const [boards, trash] = await Promise.all(
    ['all', 'trash'].map((view) => api<{ items: DrawingMeta[] }>('GET', `/api/drawings?view=${view}`)),
  );
  const refused = [boards, trash].find((answer) => !answer.ok);
  if (refused && !refused.ok && refused.status === 401) sessionEnded();
  let taken = false;
  if (boards.ok && trash.ok) {
    taken = await takeList(scopeOf(account), [...boards.data.items, ...trash.data.items]).then(() => true, () => false);
  }
  await readDevice();
  change({ server: refused ? 'failed' : 'ok' });
  return taken;
}

/** Fetches the list of the account and sends what waits here. */
export async function askServer(): Promise<void> {
  const { account, expired } = accountState();
  clearTimeout(timer);
  if (!account || expired) return drawLateThumbs(state.boards);
  await refreshList();
  const refused = state.server === 'failed';
  if (!refused) await resumeMove().catch(() => undefined);
  const sent = !refused && (await uploadAll().catch(() => false));
  await readDevice();
  const waiting = state.boards.some((b) => b.scope !== DEVICE && isPending(b));
  failures = sent ? 0 : failures + 1;
  // While the page is open: boards that wait are tried again, more and more rarely.
  if (listeners.size && !document.hidden && (refused || (waiting && !sent))) timer = setTimeout(() => void askServer(), retryDelay(failures));
  await drawLateThumbs(state.boards);
}

async function takeList(scope: string, metas: DrawingMeta[]) {
  const known = new Set(metas.map((meta) => meta.id));
  const unlisted: StoredBoard[] = [];
  await patchBoards(scope, (boards) => {
    const here = new Map(boards.map((b) => [b.id, b]));
    for (const b of boards) if (!known.has(b.id) && mayGo(b)) unlisted.push(b);
    return metas.flatMap((meta) => {
      const old = here.get(meta.id);
      const next = withMeta(old ?? newBoard(scope, meta.id, { remote: true, createdAt: meta.createdAt, updatedAt: meta.updatedAt }), meta);
      return old && JSON.stringify(old) === JSON.stringify(next) ? [] : [next];
    });
  });
  for (const board of unlisted) await removeIfGone(board);
}

/** Work the server never saw stays and becomes a board again. */
const mayGo = (b: StoredBoard) => b.remote && !isUnsent(b);

/**
 * A board the list does not name was deleted on another device, or it was made
 * while the list was on its way. Only the server can tell the two apart.
 */
async function removeIfGone({ key, id }: StoredBoard) {
  const answer = await api('GET', boardPath({ id }));
  if (answer.ok || answer.status !== 404) return;
  const now = await getBoard(key);
  if (now && mayGo(now)) await removeBoard(key);
}

/** The server's word, except where this device has a newer one it has not sent yet. */
export const withMeta = (old: StoredBoard, meta: DrawingMeta): StoredBoard => ({
  ...old,
  title: old.titleBase === null ? meta.title : old.title,
  starred: old.todo.starred ? old.starred : meta.starred,
  trashedAt: old.todo.trashed ? old.trashedAt : meta.trashedAt,
  createdAt: Math.min(old.createdAt, meta.createdAt),
  shareMode: meta.shareMode,
  shareToken: meta.shareToken,
  thumbRev: meta.thumbRev,
  listed: { rev: meta.rev, count: meta.count, updatedAt: meta.updatedAt },
});

/* ------------------------------------------------------------------ search */

const stamps = new Map<string, string>();

/** Reads the words of boards that changed since the last search. */
async function readTexts() {
  const texts = new Map(state.texts);
  for (const board of state.boards) {
    const stamp = `${board.updatedAt}/${board.since}/${board.title}`;
    if (stamps.get(board.key) === stamp || !isLoaded(board)) continue;
    const els = await elementsOf(board.key).catch(() => []);
    texts.set(board.key, normalizeSearch(els.map(elementText).join(' ')));
    stamps.set(board.key, stamp);
  }
  change({ texts });
}

let searchTimer: ReturnType<typeof setTimeout> | undefined;

/** Prepares the state for a search. The caller filters. */
export function search(q: string) {
  clearTimeout(searchTimer);
  if (!q || q === state.found.q) return;
  change({ found: { q, ids: new Set() } });
  void readTexts();
  const { account, expired } = accountState();
  if (!account || expired) return;
  searchTimer = setTimeout(async () => {
    const answers = await Promise.all(
      ['all', 'trash'].map((view) => api<{ items: DrawingMeta[] }>('GET', `/api/drawings?view=${view}&q=${encodeURIComponent(q)}`)),
    );
    if (state.found.q !== q) return;
    change({ found: { q, ids: new Set(answers.flatMap((a) => (a.ok ? a.data.items.map((item) => item.id) : []))) } });
  }, 250);
}

/* ---------------------------------------------------------------- watching */

const hear = (message: Message) => {
  if (message.type === 'net' || message.type === 'ask') return;
  if (message.type === 'picture') forgetPicture(message.key);
  if (message.type === 'moved') forgetPicture(message.to.key);
  void readDevice();
};
const onReturn = () => {
  if (!document.hidden && Date.now() - asked > FRESH) void askServer();
};

let stops: (() => void)[] | null = null;

/** While somebody looks at the list it follows this device, the other tabs and the account. */
export function watchList(fn: () => void): () => void {
  listeners.add(fn);
  if (!stops) {
    // Nobody listened for a while, so the pictures may be old ones.
    for (const { url } of state.pictures.values()) URL.revokeObjectURL(url);
    without.clear();
    state = { ...state, pictures: new Map() };
    window.addEventListener('focus', onReturn);
    window.addEventListener('online', onReturn);
    const account = onAccountChange(() => {
      state = { ...state, server: 'unknown' };
      void readDevice().then(askServer);
    });
    stops = [listen(hear), account, () => window.removeEventListener('focus', onReturn), () => window.removeEventListener('online', onReturn)];
    void readDevice().then(askServer);
  }
  return () => {
    listeners.delete(fn);
    if (listeners.size) return;
    clearTimeout(timer);
    stops?.forEach((stop) => stop());
    stops = null;
  };
}
