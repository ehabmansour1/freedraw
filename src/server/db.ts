import type { Client } from '@libsql/client';
import type { BatchItem } from 'drizzle-orm/batch';
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import { drizzle } from 'drizzle-orm/libsql/http';
import { databaseConfig } from './env';
import * as schema from './schema';

export type Db = LibSQLDatabase<typeof schema> & { $client: Client };

/** One part of a batch, which runs as a single transaction. */
export type Statement = BatchItem<'sqlite'>;

const BUSY_TIMEOUT = 5_000;

async function connect(): Promise<Db> {
  const { url, authToken } = databaseConfig();
  if (!url.startsWith('file:')) {
    const { createClient } = await import('@libsql/client/http');
    return drizzle({ client: createClient({ url, authToken }), schema });
  }
  // The file driver is a native module. Loading it only here keeps it out of production.
  const [{ createClient }, { mkdirSync }, { dirname }] = await Promise.all([
    import('@libsql/client/sqlite3'),
    import('node:fs'),
    import('node:path'),
  ]);
  mkdirSync(dirname(url.slice('file:'.length)), { recursive: true });
  const client = createClient({ url, timeout: BUSY_TIMEOUT });
  await client.execute('PRAGMA journal_mode = WAL');
  return drizzle({ client, schema });
}

let db: Promise<Db> | undefined;

/** The database, opened on first use. A failed attempt is not remembered. */
export function getDb(): Promise<Db> {
  db ??= connect().catch((error) => {
    db = undefined;
    throw error;
  });
  return db;
}

/** Closes the connection, so tests can delete their file and scripts can exit. */
export async function closeDb(): Promise<void> {
  const open = db;
  db = undefined;
  if (open) (await open).$client.close();
}
