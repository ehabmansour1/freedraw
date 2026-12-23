import { migrate } from 'drizzle-orm/libsql/migrator';
import { getDb } from './db';

const RETRY_AFTER = 3_000;

/**
 * Applies the pending files of drizzle/ and is safe to repeat. Two deployments
 * may build at the same moment: the slower one fails on a table that exists by
 * then, and finds nothing left to do on its second look.
 */
export async function runMigrations(migrationsFolder = 'drizzle'): Promise<void> {
  const db = await getDb();
  try {
    await migrate(db, { migrationsFolder });
  } catch {
    await new Promise((resolve) => setTimeout(resolve, RETRY_AFTER));
    await migrate(db, { migrationsFolder });
  }
}
