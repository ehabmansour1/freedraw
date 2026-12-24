const MAX_NAME = 80;

const NOBODY = 'ضيف';

/** So many digits are a phone number, or a date of birth. */
const PRIVATE = /\d{7}/;

/** "sami.nasser+work@…" becomes "sami nasser": readable, and no longer an address. */
export function nameFromEmail(email: string): string {
  const local = email.split('@')[0].split('+')[0];
  if (PRIVATE.test(local.replace(/[._-]+/g, ''))) return NOBODY;
  return local.replace(/[._-]+/g, ' ').trim().slice(0, MAX_NAME) || NOBODY;
}

/** What other people see. Some type their address as their name; that never leaves the server. */
export const displayName = (name: string) => (name.includes('@') ? nameFromEmail(name) : name);

export const shorten = (name: string) => name.trim().slice(0, MAX_NAME);

export const cleanName = (name: string, email: string) => shorten(name) || nameFromEmail(email);

const MAX_LABEL = 60;

/** A name that a program gave itself: on one line, and without the signs that turn or hide the text around it. */
export const cleanLabel = (name: string) =>
  name.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\s]+/gu, ' ').trim().slice(0, MAX_LABEL).trim();
