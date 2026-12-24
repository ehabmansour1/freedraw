import { DrizzleQueryError } from 'drizzle-orm';

/**
 * Database errors carry the failed statement with its values: addresses, board
 * content, session tokens. Only the driver's own short message is safe to log.
 */
export function describeError(error: unknown): string {
  if (!(error instanceof Error)) return typeof error;
  if (error.cause instanceof Error) return describeError(error.cause);
  if (error instanceof DrizzleQueryError) return error.name;
  return `${error.name}: ${error.message}`;
}

/** Share links and tickets are secrets too. */
export const safePath = (url: string) => new URL(url).pathname.replace(/\/(share|ticket)\/[^/]+/, '/$1/…');
