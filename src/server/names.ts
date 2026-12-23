const MAX_NAME = 80;

/** "sami.nasser+work@…" becomes "sami nasser": readable, and no longer an address. */
export function nameFromEmail(email: string): string {
  const local = email.split('@')[0].split('+')[0];
  return local.replace(/[._-]+/g, ' ').trim().slice(0, MAX_NAME) || 'ضيف';
}

/** What other people see. Some type their address as their name; that never leaves the server. */
export const displayName = (name: string) => (name.includes('@') ? nameFromEmail(name) : name);

export const shorten = (name: string) => name.trim().slice(0, MAX_NAME);

export const cleanName = (name: string, email: string) => shorten(name) || nameFromEmail(email);
