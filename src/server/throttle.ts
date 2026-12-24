import type { Caller } from './access';
import { takeAttempt, type Limit } from './attempts';
import { HttpError } from './errors';

/**
 * How often one person, or everybody together through one share link, may write.
 * Network addresses are never counted: a whole classroom shares one, and each
 * pupil may open many boards.
 */

const MINUTE = 60_000;

/** Guests of a link are one caller, so a link gets room for a full class. */
const FOR_A_CLASS = 10;

const limitOf = (who: Caller, max: number) => (who.userId ? max : max * FOR_A_CLASS);
const callerKey = (who: Caller, boardId: string) => (who.userId ? `user:${who.userId}` : `link:${boardId}`);

/** Pushes are counted inside the transaction that stores them, see sync.ts. */
export const PUSHES = { window: MINUTE, max: (who: Caller) => limitOf(who, 400) };
export const pushKey = (who: Caller, boardId: string) => `push:${callerKey(who, boardId)}`;

const UPLOADS: Limit = { purpose: 'upload', max: 300, window: 10 * MINUTE };
const SHARING: Limit = { purpose: 'share', max: 40, window: 10 * MINUTE };
const VERSIONS: Limit = { purpose: 'version', max: 20, window: 10 * MINUTE };

async function take(limit: Limit, who: Caller, boardId: string, max = limitOf(who, limit.max)) {
  const wait = await takeAttempt({ ...limit, max }, callerKey(who, boardId));
  if (wait) throw new HttpError(429, 'busy');
}

/** Pictures and thumbnails. */
export const countUpload = (who: Caller, boardId: string) => take(UPLOADS, who, boardId);
export const countSharing = (who: Caller, boardId: string) => take(SHARING, who, boardId);
/** Named versions. A class shares the slots of its board, so it gets no more tries than one person. */
export const countVersion = (who: Caller, boardId: string) => take(VERSIONS, who, boardId, VERSIONS.max);

const POLLS = 900;
const polls = new Map<string, number>();
let pollsUntil = 0;

/**
 * Reading must stay cheap, so polls are counted in the memory of this server
 * only. That stops a runaway tab, which always reaches the same few servers.
 */
export function checkPolls(who: Caller, boardId: string) {
  const now = Date.now();
  if (now >= pollsUntil) {
    polls.clear();
    pollsUntil = now + MINUTE;
  }
  const key = callerKey(who, boardId);
  const count = (polls.get(key) ?? 0) + 1;
  polls.set(key, count);
  if (count > limitOf(who, POLLS)) throw new HttpError(429, 'busy');
}
