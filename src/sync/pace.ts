import type { Role, ShareMode } from './types';

/** How often to ask the server for news. Every request counts against a small monthly budget. */

const SECOND = 1000;
const MINUTE = 60 * SECOND;

export interface Moment {
  now: number;
  role: Role;
  shareMode: ShareMode;
  /** Others on the board now. */
  company: boolean;
  /** Our pointer moved, and somebody is there to see it. */
  pointing: boolean;
  /** Last change or movement of somebody else, 0 for never. */
  others: number;
  /** Last change here. */
  local: number;
  /** The person last touched this page. */
  awake: number;
}

/** Time until the next question, or null when nobody needs one. */
export function nextPoll(m: Moment): number | null {
  // Only this account can change a private board: asking when it is opened is enough.
  if (m.shareMode === 'off') return null;
  if (m.role === 'view') return m.now - m.awake > 10 * MINUTE ? null : 15 * SECOND;
  if (m.now - Math.max(m.others, m.local, m.awake) > 4 * MINUTE) return null;
  if (m.company && m.pointing) return 1.5 * SECOND;
  return Math.min(8 * SECOND, Math.max(1.5 * SECOND, (m.now - m.others) / 4));
}

/** The server forgets a visitor after 20 seconds. */
export const HELLO_EVERY = 12 * SECOND;

const WAIT_AFTER_CHANGE = 800;
const LONGEST_WAIT = 3 * SECOND;

/** When to send: shortly after the last change, but never long after the first one. */
export const pushDelay = (now: number, firstUnsent: number) =>
  Math.max(0, Math.min(WAIT_AFTER_CHANGE, firstUnsent + LONGEST_WAIT - now));

/** Pause after the nth failure in a row, a little random so that a class does not come back in step. */
export const retryDelay = (failures: number, chance = Math.random()) =>
  Math.min(MINUTE, 2 * SECOND * 2 ** Math.min(failures - 1, 6)) * (0.8 + chance * 0.4);
