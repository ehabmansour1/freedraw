import { randomInt } from 'node:crypto';
import { and, count, eq, exists, sql } from 'drizzle-orm';
import { clearAttempts, RECOVER_ACCOUNT, SIGN_IN } from './attempts';
import { getAuth } from './auth';
import { getDb } from './db';
import { account, passkey, recovery, session, user } from './schema';

/**
 * The way back into an account without a mail provider: one code per account,
 * shown once and stored as the same slow hash as passwords. Using it sets a new
 * password, signs out every device and replaces the code.
 */

/** Without I, L, O, U, 0 and 1, which are easy to misread on paper. */
const LETTERS = 'ABCDEFGHJKMNPQRSTVWXYZ23456789';
const GROUPS = 5;
const GROUP = 4;

/** 98 random bits, in groups that are easy to copy by hand. */
export function makeCode(): string {
  const group = () => Array.from({ length: GROUP }, () => LETTERS[randomInt(LETTERS.length)]).join('');
  return Array.from({ length: GROUPS }, group).join('-');
}

/** What people type: small letters, spaces instead of dashes, Arabic digits. */
export const readCode = (typed: string) =>
  typed
    .replace(/[\u0660-\u0669\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) & 15))
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');

const passwords = async () => (await (await getAuth()).$context).password;

export interface RecoveryState {
  /** When the current code was made, null when there is none. */
  createdAt: number | null;
  /** The other way back in. */
  passkeys: number;
}

export async function recoveryState(userId: string): Promise<RecoveryState> {
  const db = await getDb();
  const [[code], [keys]] = await db.batch([
    db.select({ createdAt: recovery.createdAt }).from(recovery).where(eq(recovery.userId, userId)),
    db.select({ n: count() }).from(passkey).where(eq(passkey.userId, userId)),
  ]);
  return { createdAt: code?.createdAt ?? null, passkeys: keys.n };
}

/** Makes the code of an account; an earlier one stops working. */
export async function issueCode(userId: string): Promise<string> {
  const code = makeCode();
  const values = { hash: await (await passwords()).hash(readCode(code)), createdAt: Date.now() };
  const db = await getDb();
  await db.insert(recovery).values({ userId, ...values }).onConflictDoUpdate({ target: recovery.userId, set: values });
  return code;
}

let decoy: Promise<string> | undefined;

/**
 * Trades a code for a new password and returns the next code, or null when the
 * address and the code do not belong together. An unknown address takes the same
 * time and gets the same answer.
 */
export async function recoverAccount(email: string, typed: string, newPassword: string): Promise<string | null> {
  const db = await getDb();
  const { hash, verify } = await passwords();
  const [found] = await db
    .select({ userId: user.id, hash: recovery.hash, login: account.id })
    .from(user)
    .innerJoin(recovery, eq(recovery.userId, user.id))
    .leftJoin(account, and(eq(account.userId, user.id), eq(account.providerId, 'credential')))
    .where(eq(user.email, email.trim().toLowerCase()));
  decoy ??= hash('decoy');
  const right = await verify({ hash: found?.hash ?? (await decoy), password: readCode(typed) });
  if (!found || !right) return null;

  const code = makeCode();
  const [password, nextHash] = await Promise.all([hash(newPassword), hash(readCode(code))]);
  const now = new Date();
  const { userId } = found;
  // Two requests with one code: only the first finds the old hash, and the rest depends on it.
  const won = exists(
    db.select({ one: sql`1` }).from(recovery).where(and(eq(recovery.userId, userId), eq(recovery.hash, nextHash))),
  );
  const [swapped] = await db.batch([
    db
      .update(recovery)
      .set({ hash: nextHash, createdAt: now.getTime() })
      .where(and(eq(recovery.userId, userId), eq(recovery.hash, found.hash)))
      .returning({ userId: recovery.userId }),
    db.update(account).set({ password, updatedAt: now }).where(and(eq(account.userId, userId), eq(account.providerId, 'credential'), won)),
    db.delete(session).where(and(eq(session.userId, userId), won)),
  ]);
  if (!swapped.length) return null;
  if (!found.login) {
    // Joined with Google until now: this gives the account its first password.
    await db.insert(account).values({
      id: crypto.randomUUID(), accountId: userId, providerId: 'credential', userId, password, createdAt: now, updatedAt: now,
    });
  }
  await Promise.all([clearAttempts(RECOVER_ACCOUNT, email), clearAttempts(SIGN_IN, email)]);
  return code;
}
