/**
 * Which advice this device should give, kept from one visit to the next. A line
 * that is known before the first paint has its place on the page at once; one
 * that waits for an answer would push the boards away under a finger.
 */

/** Its boards are nowhere else. */
export const DEVICE_ONLY = 'device-only-reminder';
/** The account has no way back in besides the password. */
export const recoveryKey = (user: string) => `recovery-reminder-${user}`;

const DUE = 'due';
/** Waved away, and never asked again. */
const HIDDEN = '1';

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Private mode: decided anew on every visit.
  }
}

export const isDue = (key: string) => read(key) === DUE;
export const isHidden = (key: string) => read(key) === HIDDEN;

/** Notes what is true now, for the next visit. */
export function noteReminder(key: string, due: boolean) {
  if (!isHidden(key) && isDue(key) !== due) write(key, due ? DUE : null);
}

export const hideReminder = (key: string) => write(key, HIDDEN);
