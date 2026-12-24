import type { Caller } from '../access';
import { takeAttempt, type Limit } from '../attempts';
import { appDevice, type Permit } from '../connections';
import { Problem } from './problem';

/** One request of an AI app: for whom it works, and what it may do. */
export interface Work {
  userId: string;
  who: Caller;
  permit: Permit;
  /** Names this app among the devices of a board. */
  client: string;
  /** Runs once the answer is on its way. */
  later(job: () => Promise<void>): void;
}

export const startWork = (permit: Permit, later: Work['later']): Work => ({
  userId: permit.userId,
  who: { userId: permit.userId, token: null },
  permit,
  client: appDevice(permit.id),
  later,
});

const MINUTE = 60_000;

/** An app that runs in circles is stopped before it costs much, a busy one is not. */
const CALLS = 240;
const calls = new Map<string, number>();
let callsUntil = 0;

/** Counted in the memory of this server, like the polls of a browser: asking the database would cost more than most calls. */
export function countCall({ permit }: Pick<Work, 'permit'>) {
  const now = Date.now();
  if (now >= callsUntil) {
    calls.clear();
    callsUntil = now + MINUTE;
  }
  const count = (calls.get(permit.id) ?? 0) + 1;
  calls.set(permit.id, count);
  if (count > CALLS) throw new Problem('Too many calls in one minute. Wait a minute, then go on.');
}

/** Work that takes a while on this server, or room that is hard to get back. */
const PICTURES: Limit = { purpose: 'ai-picture', max: 150, window: 10 * MINUTE };
const NEW_BOARDS: Limit = { purpose: 'ai-board', max: 60, window: 10 * MINUTE };
/** Counted apart from what the person does by hand, so that a busy app never keeps them from it. */
const UPLOADS: Limit = { purpose: 'ai-upload', max: 300, window: 10 * MINUTE };
const SHARING: Limit = { purpose: 'ai-share', max: 40, window: 10 * MINUTE };
const VERSIONS: Limit = { purpose: 'ai-version', max: 20, window: 10 * MINUTE };

async function take(limit: Limit, userId: string) {
  const wait = await takeAttempt(limit, userId);
  if (wait) throw new Problem(`That was too often. Try again in ${Math.ceil(wait / 60)} minutes.`);
}

export const countPicture = (work: Work) => take(PICTURES, work.userId);
export const countNewBoard = (work: Work) => take(NEW_BOARDS, work.userId);
export const countUpload = (work: Work) => take(UPLOADS, work.userId);
export const countSharing = (work: Work) => take(SHARING, work.userId);
export const countVersion = (work: Work) => take(VERSIONS, work.userId);
