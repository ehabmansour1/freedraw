import { createHmac } from 'node:crypto';
import { eq, lte, sql } from 'drizzle-orm';
import { getDb } from './db';
import { authSecret } from './env';
import { attempt } from './schema';

/**
 * Counts tries in the database, because the next request may reach another
 * server. The window starts with the first try and is not extended by the
 * refused ones, so nobody can keep an account locked for good.
 */

export interface Limit {
  purpose: string;
  max: number;
  /** Milliseconds. */
  window: number;
}

const MINUTE = 60_000;

/** Per account, whatever address the guesses come from. A correct password clears it. */
export const SIGN_IN: Limit = { purpose: 'sign-in', max: 10, window: 15 * MINUTE };
export const RECOVER_ACCOUNT: Limit = { purpose: 'recover', max: 5, window: 15 * MINUTE };
/** Each try costs a slow hash, known account or not. */
export const RECOVER_ADDRESS: Limit = { purpose: 'recover-ip', max: 30, window: 15 * MINUTE };

const keyOf = (limit: Limit, who: string) =>
  `${limit.purpose}:${createHmac('sha256', authSecret()).update(who.trim().toLowerCase()).digest('base64url')}`;

/** Counts one try. Returns the seconds to wait, 0 when it may go ahead. */
export async function takeAttempt(limit: Limit, who: string, now = Date.now()): Promise<number> {
  const db = await getDb();
  const [, [row]] = await db.batch([
    // Finished windows go first, so a row that is still there belongs to a running one.
    db.delete(attempt).where(lte(attempt.until, now)),
    db
      .insert(attempt)
      .values({ key: keyOf(limit, who), count: 1, until: now + limit.window })
      .onConflictDoUpdate({ target: attempt.key, set: { count: sql`${attempt.count} + 1` } })
      .returning(),
  ]);
  return row.count > limit.max ? Math.max(1, Math.ceil((row.until - now) / 1000)) : 0;
}

export async function clearAttempts(limit: Limit, who: string): Promise<void> {
  const db = await getDb();
  await db.delete(attempt).where(eq(attempt.key, keyOf(limit, who)));
}
