import type { Role, ShareMode } from './types';

/** How often to ask the server for news. Every request counts against a small monthly budget. */

const SECOND = 1000;
const MINUTE = 60 * SECOND;

export interface Moment {
  now: number;
  role: Role;
  shareMode: ShareMode;
  /** An AI app is connected to the account, and may change a private board as well. */
  assisted: boolean;
  /** An AI app works on the board, or may turn the slides that are shown here. */
  helped: boolean;
  /** How many others are on the board now. */
  others: number;
  /** Our pointer moved. */
  pointing: boolean;
  /** Last change or movement of somebody else, 0 for never. */
  heard: number;
  /** Last change here. */
  local: number;
  /** The person last touched this page. */
  awake: number;
}

/** Everybody asks and sends for themselves, so the more there are, the rarer each: a class of 30 costs little more than a table of six. */
const crowd = (others: number) => Math.max(1, (others + 1) / 6);

const LIVELY = 1.5 * SECOND;
const QUIET = 8 * SECOND;

/** Time until the next question, or null when nobody needs one. */
export function nextPoll(m: Moment): number | null {
  // Only this account can change a private board: asking when it is opened is enough, unless it has a helper.
  if (m.shareMode === 'off' && !m.assisted) return null;
  if (m.role === 'view') return m.now - m.awake > 10 * MINUTE ? null : 15 * SECOND;
  // Whoever presents with a helper may talk about one slide for long, without touching anything.
  if (m.now - Math.max(m.heard, m.local, m.awake) > (m.helped ? 15 : 4) * MINUTE) return null;
  const shortest = LIVELY * crowd(m.others);
  const wait = m.others && m.pointing ? shortest : Math.max(shortest, (m.now - m.heard) / 4);
  return Math.min(QUIET, wait);
}

/** The server forgets a visitor after 20 seconds. */
export const HELLO_EVERY = 12 * SECOND;

export interface Unsent {
  now: number;
  shareMode: ShareMode;
  others: number;
  /** The oldest change that waits. */
  first: number;
}

/**
 * When to send: some time after the last change, but never long after the first
 * one. Nobody watches a private board, and this device has every stroke
 * already, so there it can wait longer. Leaving the page sends at once.
 */
export function pushDelay({ now, shareMode, others, first }: Unsent): number {
  const slower = crowd(others);
  const [pause, longest] =
    shareMode === 'off' && !others ? [8 * SECOND, 20 * SECOND] : [Math.min(QUIET, 0.8 * SECOND * slower), Math.min(QUIET, 3 * SECOND * slower)];
  return Math.max(0, Math.min(pause, first + longest - now));
}

/** Pause after the nth failure in a row, a little random so that a class does not come back in step. */
export const retryDelay = (failures: number, chance = Math.random()) =>
  Math.min(MINUTE, 2 * SECOND * 2 ** Math.min(failures - 1, 6)) * (0.8 + chance * 0.4);
