import { openDB, type DBSchema, type IDBPDatabase, type IDBPTransaction } from 'idb';
import type { El, FileData } from '@/engine/types';
import { fromBase64, toBase64 } from '@/export/binary';
import { SCHEMA, Slice, type Need, type Pending, type StoredBoard } from './slice';
import { StorageError, type Vault } from './vault';

/** The device database. Every key starts with the board key, which starts with the account. */

interface StoredFile {
  mime: FileData['mime'];
  w: number;
  h: number;
  bytes: Uint8Array<ArrayBuffer>;
}

const toStored = ({ mime, w, h, dataUrl }: FileData): StoredFile => ({
  mime, w, h, bytes: fromBase64(dataUrl.slice(dataUrl.indexOf(',') + 1)),
});

export interface StoredThumb {
  mime: string;
  bytes: ArrayBuffer;
  /** Number of this very picture on the server, null until it is sent. */
  rev: number | null;
  /** When it was drawn. Older than the last change, it shows an earlier state. */
  at: number;
}

type RowKey = [board: string, id: string];

interface Schema extends DBSchema {
  boards: { key: string; value: StoredBoard };
  elements: { key: RowKey; value: El };
  outbox: { key: RowKey; value: Pending };
  files: { key: RowKey; value: StoredFile };
  uploads: { key: RowKey; value: number };
  thumbs: { key: string; value: StoredThumb };
  meta: { key: string; value: unknown };
}
type Db = IDBPDatabase<Schema>;

const NAME = 'freedraw';
const VERSION = 1;
const BOARD_ROWS = ['elements', 'outbox', 'files', 'uploads'] as const;

/** A newer version of the app has changed the records; this one must not touch them. */
export class NewerSchemaError extends Error {}

async function connect(): Promise<Db> {
  return openDB<Schema>(NAME, VERSION, {
    upgrade(db, from) {
      if (from < 1) {
        db.createObjectStore('boards', { keyPath: 'key' });
        for (const name of BOARD_ROWS) db.createObjectStore(name);
        db.createObjectStore('thumbs');
        db.createObjectStore('meta');
      }
    },
    // Another tab runs a newer version and waits for this one to let go.
    blocking(_now, _next, event) {
      (event.target as IDBDatabase).close();
      connection = undefined;
    },
    terminated() {
      connection = undefined;
    },
  });
}

let connection: Promise<Db> | undefined;

/** Fails with StorageError where the browser offers no storage, as in some private windows. */
export function database(): Promise<Db> {
  connection ??= connect().catch((error: unknown) => {
    connection = undefined;
    if (error instanceof DOMException && error.name === 'VersionError') throw new NewerSchemaError();
    throw new StorageError();
  });
  return connection;
}

/** Turns every way a write can fail into one the interface understands. */
export async function guarded<T>(work: (db: Db) => Promise<T>, again = true): Promise<T> {
  const db = await database();
  try {
    return await work(db);
  } catch (error) {
    if (!(error instanceof DOMException)) throw error;
    // The connection was closed under us, for example by the browser in the background.
    if (error.name === 'InvalidStateError' && again) {
      connection = undefined;
      return guarded(work, false);
    }
    throw new StorageError();
  }
}

/** Brings a record of an earlier version up to date. */
function upgradeBoard(board: StoredBoard): StoredBoard {
  if (board.v > SCHEMA) throw new NewerSchemaError();
  return board;
}

const rowsOf = (key: string) => IDBKeyRange.bound([key], [key, []]);
/** Above this many rows one read of the whole board is faster than single ones. */
const MANY = 150;

type Tx = IDBPTransaction<Schema, ('boards' | 'elements' | 'outbox')[], 'readwrite' | 'readonly'>;

async function table<V>(
  store: { getAllKeys(r: IDBKeyRange): Promise<RowKey[]>; getAll(r: IDBKeyRange): Promise<V[]>; get(k: RowKey): Promise<V | undefined> },
  key: string,
  ids: readonly string[] | null,
): Promise<Map<string, V>> {
  if (!ids || ids.length > MANY) {
    const [keys, values] = await Promise.all([store.getAllKeys(rowsOf(key)), store.getAll(rowsOf(key))]);
    return new Map(keys.map(([, id], i) => [id, values[i]]));
  }
  const values = await Promise.all(ids.map((id) => store.get([key, id])));
  return new Map(ids.flatMap((id, i) => (values[i] === undefined ? [] : [[id, values[i]] as [string, V]])));
}

async function load(tx: Tx, key: string, need: Need): Promise<Slice | null> {
  const board = await tx.objectStore('boards').get(key);
  if (!board) return null;
  const outbox = tx.objectStore('outbox');
  const elements = tx.objectStore('elements');
  const ids = typeof need === 'string' ? null : need;
  const pending = await table<Pending>(outbox, key, ids);
  const els = await table<El>(elements, key, need === 'unsent' ? [...pending.keys()] : ids);
  return new Slice(upgradeBoard(board), els, pending);
}

export class DeviceVault implements Vault {
  constructor(readonly key: string) {}

  update<T>(need: Need, work: (slice: Slice) => T): Promise<T | null> {
    return guarded(async (db) => {
      const tx = db.transaction(['boards', 'elements', 'outbox'], 'readwrite');
      const slice = await load(tx, this.key, need);
      if (!slice) return null;
      const result = work(slice);
      const elements = tx.objectStore('elements');
      const outbox = tx.objectStore('outbox');
      const writes: Promise<unknown>[] = [];
      for (const id of slice.touchedEls) {
        const el = slice.els.get(id);
        writes.push(el ? elements.put(el, [this.key, id]) : elements.delete([this.key, id]));
      }
      for (const id of slice.touchedPending) {
        const p = slice.pending.get(id);
        writes.push(p ? outbox.put(p, [this.key, id]) : outbox.delete([this.key, id]));
      }
      if (slice.touchedBoard) writes.push(tx.objectStore('boards').put({ ...slice.board, v: SCHEMA }));
      await Promise.all([...writes, tx.done]);
      return result;
    });
  }

  files(ids: readonly string[]): Promise<FileData[]> {
    return guarded(async (db) => {
      const rows = await Promise.all(ids.map((id) => db.get('files', [this.key, id])));
      return ids.flatMap((id, i) => {
        const row = rows[i];
        return row ? [{ id, mime: row.mime, w: row.w, h: row.h, dataUrl: `data:${row.mime};base64,${toBase64(row.bytes)}` }] : [];
      });
    });
  }

  addFiles(files: readonly FileData[], upload: boolean): Promise<void> {
    return guarded(async (db) => {
      const tx = db.transaction(['files', 'uploads'], 'readwrite');
      const known = await Promise.all(files.map((file) => tx.objectStore('files').getKey([this.key, file.id])));
      const writes = files.flatMap((file, i) => {
        if (known[i]) return [];
        return [
          tx.objectStore('files').put(toStored(file), [this.key, file.id]),
          ...(upload ? [tx.objectStore('uploads').put(Date.now(), [this.key, file.id])] : []),
        ];
      });
      await Promise.all([...writes, tx.done]);
    });
  }

  uploads(): Promise<string[]> {
    return guarded(async (db) => (await db.getAllKeys('uploads', rowsOf(this.key))).map(([, id]) => id));
  }

  uploaded(id: string): Promise<void> {
    return guarded((db) => db.delete('uploads', [this.key, id]));
  }

  resendFiles(): Promise<void> {
    return guarded(async (db) => {
      const tx = db.transaction(['files', 'uploads'], 'readwrite');
      const keys = await tx.objectStore('files').getAllKeys(rowsOf(this.key));
      await Promise.all([...keys.map((key) => tx.objectStore('uploads').put(Date.now(), key)), tx.done]);
    });
  }
}

/* ------------------------------------------------------------ whole boards */

/** The new board together with its elements and pictures, or nothing at all. */
export function insertBoard(board: StoredBoard, els: El[], files: FileData[]): Promise<void> {
  return guarded(async (db) => {
    const tx = db.transaction(['boards', 'elements', 'outbox', 'files', 'uploads'], 'readwrite');
    const pending: Pending = { base: null, sent: null, refused: null };
    const writes: Promise<unknown>[] = [tx.objectStore('boards').put(board)];
    for (const el of els) {
      writes.push(tx.objectStore('elements').put(el, [board.key, el.id]));
      writes.push(tx.objectStore('outbox').put(pending, [board.key, el.id]));
    }
    for (const file of files) {
      writes.push(tx.objectStore('files').put(toStored(file), [board.key, file.id]));
      writes.push(tx.objectStore('uploads').put(Date.now(), [board.key, file.id]));
    }
    await Promise.all([...writes, tx.done]);
  });
}

/** All rows of a board. Reading often still works when nothing can be written any more. */
export const readBoard = (key: string): Promise<Slice | null> =>
  guarded((db) => load(db.transaction(['boards', 'elements', 'outbox'], 'readonly'), key, 'all'));

/** Puts a board back that was in memory only, in place of what is stored under its key. */
export function writeBoard({ board, els, pending }: Slice, files: FileData[], uploads: string[]): Promise<void> {
  return guarded(async (db) => {
    const { key } = board;
    const tx = db.transaction(['boards', ...BOARD_ROWS], 'readwrite');
    const waiting = new Set(uploads);
    const writes: Promise<unknown>[] = [
      tx.objectStore('boards').put({ ...board, v: SCHEMA }),
      ...BOARD_ROWS.map((name) => tx.objectStore(name).delete(rowsOf(key))),
    ];
    for (const [id, el] of els) writes.push(tx.objectStore('elements').put(el, [key, id]));
    for (const [id, row] of pending) writes.push(tx.objectStore('outbox').put(row, [key, id]));
    for (const file of files) {
      writes.push(tx.objectStore('files').put(toStored(file), [key, file.id]));
      if (waiting.has(file.id)) writes.push(tx.objectStore('uploads').put(Date.now(), [key, file.id]));
    }
    await Promise.all([...writes, tx.done]);
  });
}

export const getBoard = (key: string): Promise<StoredBoard | undefined> =>
  guarded(async (db) => {
    const board = await db.get('boards', key);
    return board && upgradeBoard(board);
  });

const inScope = (scope: string) => IDBKeyRange.bound(`${scope}/`, `${scope}/\uffff`);

const boardsWithin = (range: IDBKeyRange): Promise<StoredBoard[]> =>
  guarded(async (db) => (await db.getAll('boards', range)).filter((board) => board.v <= SCHEMA));

export const boardsIn = (scope: string) => boardsWithin(inScope(scope));
/** Boards of other people, opened through a link. */
export const linkedBoards = () => boardsWithin(IDBKeyRange.bound('link:', 'link:\uffff'));

/** Reads, changes and writes one board record without touching its elements. */
export function patchBoard(key: string, change: (board: StoredBoard | undefined) => StoredBoard | null): Promise<StoredBoard | null> {
  return guarded(async (db) => {
    const tx = db.transaction('boards', 'readwrite');
    const old = await tx.store.get(key);
    const next = change(old && upgradeBoard(old));
    if (next && next !== old) await tx.store.put({ ...next, v: SCHEMA });
    await tx.done;
    return next;
  });
}

export function removeBoard(key: string): Promise<void> {
  return guarded(async (db) => {
    const tx = db.transaction(['boards', 'thumbs', ...BOARD_ROWS], 'readwrite');
    await Promise.all([
      tx.objectStore('boards').delete(key),
      tx.objectStore('thumbs').delete(key),
      ...BOARD_ROWS.map((name) => tx.objectStore(name).delete(rowsOf(key))),
      tx.done,
    ]);
  });
}

/** Changes many board records at once. `change` returns the records to write. */
export function patchBoards(scope: string, change: (boards: StoredBoard[]) => StoredBoard[]): Promise<void> {
  return guarded(async (db) => {
    const tx = db.transaction('boards', 'readwrite');
    const all = (await tx.store.getAll(inScope(scope))).filter((board) => board.v <= SCHEMA);
    await Promise.all([...change(all).map((board) => tx.store.put({ ...board, v: SCHEMA })), tx.done]);
  });
}

/** Gives a board another key in one step, so a crash leaves it in exactly one place. */
export function moveBoard(from: string, to: Pick<StoredBoard, 'key' | 'scope' | 'id' | 'todo'>): Promise<void> {
  return guarded(async (db) => {
    const tx = db.transaction(['boards', 'thumbs', ...BOARD_ROWS], 'readwrite');
    const board = await tx.objectStore('boards').get(from);
    if (!board) return;
    const writes: Promise<unknown>[] = [
      tx.objectStore('boards').put({ ...board, ...to, claim: null }),
      tx.objectStore('boards').delete(from),
    ];
    const thumb = await tx.objectStore('thumbs').get(from);
    if (thumb) writes.push(tx.objectStore('thumbs').put(thumb, to.key), tx.objectStore('thumbs').delete(from));
    for (const name of BOARD_ROWS) {
      const store = tx.objectStore(name);
      const [keys, values] = await Promise.all([store.getAllKeys(rowsOf(from)), store.getAll(rowsOf(from))]);
      keys.forEach(([, id], i) => writes.push(store.put(values[i] as never, [to.key, id])));
      writes.push(store.delete(rowsOf(from)));
    }
    await Promise.all([...writes, tx.done]);
  });
}

export const getThumb = (key: string) => guarded((db) => db.get('thumbs', key));
export const putThumb = (key: string, thumb: StoredThumb) => guarded((db) => db.put('thumbs', thumb, key));

/** Visible elements of a stored board, for searching. */
export const elementsOf = (key: string): Promise<El[]> =>
  guarded(async (db) => (await db.getAll('elements', rowsOf(key))).filter((el) => !el.deleted));
