import { createHmac } from 'node:crypto';
import type { BetterAuthOptions } from 'better-auth';
import { getIP } from 'better-auth/api';
import { inArray, lte, sql } from 'drizzle-orm';
import { getDb } from './db';
import { authSecret } from './env';
import { attempt } from './schema';

/**
 * Counts tries in the database, because the next request may reach another
 * server. The window starts with the first try and is not extended by the
 * refused ones.
 *
 * Tries for an account are counted twice. The strict limit is for one network
 * address, so a stranger who guesses only locks the door for themselves. The
 * high one is for all addresses together, and still far too low for guessing.
 */

export interface Limit {
  purpose: string;
  max: number;
  /** Milliseconds. */
  window: number;
}

const MINUTE = 60_000;

/** One account from one address. A correct password clears it. */
export const SIGN_IN: Limit = { purpose: 'sign-in', max: 10, window: 15 * MINUTE };
export const RECOVER_ACCOUNT: Limit = { purpose: 'recover', max: 5, window: 15 * MINUTE };
/** The same account from everywhere. */
export const EVERYWHERE = 100;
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

/** Network address a request came from. */
export const addressOf = (from: Request | Headers | undefined, options: BetterAuthOptions): string =>
  (from && getIP(from, options)) || 'unknown';

const pair = (email: string, address: string) => `${email.trim()} ${address}`;
const everywhere = (limit: Limit): Limit => ({ ...limit, purpose: `${limit.purpose}-all`, max: EVERYWHERE });

/**
 * Counts one try to get into an account, as takeAttempt does. The strict limit
 * comes first: what it refuses does not count for everybody else.
 */
export const tryAccount = async (limit: Limit, email: string, address: string): Promise<number> =>
  (await takeAttempt(limit, pair(email, address))) || takeAttempt(everywhere(limit), email);

/** The right person came in. */
export async function clearTries(limit: Limit, email: string, address: string): Promise<void> {
  const db = await getDb();
  await db.delete(attempt).where(inArray(attempt.key, [keyOf(limit, pair(email, address)), keyOf(everywhere(limit), email)]));
}
