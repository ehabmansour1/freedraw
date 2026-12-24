import type { PublicConfig } from '@/sync/types';

/**
 * Everything the server reads from the environment. Values are read when they
 * are needed, never while a module loads, so `next build` works without them.
 */

const DEV_SECRET = 'freedraw-development-only-secret-do-not-use-in-production';
const DEV_PORT = 3100;

export const isProduction = () => process.env.NODE_ENV === 'production';

function required(name: string, why: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set. ${why}`);
  return value;
}

export interface DatabaseConfig {
  url: string;
  authToken?: string;
}

/** Turso in production, a file everywhere else. FREEDRAW_DB is for tests and CI. */
export function databaseConfig(): DatabaseConfig {
  if (process.env.FREEDRAW_DB) return { url: process.env.FREEDRAW_DB };
  const url = process.env.TURSO_DATABASE_URL;
  if (url) return { url, authToken: process.env.TURSO_AUTH_TOKEN };
  if (isProduction() || process.env.VERCEL) {
    throw new Error(
      'TURSO_DATABASE_URL is not set. Production needs TURSO_DATABASE_URL and TURSO_AUTH_TOKEN; there is no local fallback.',
    );
  }
  return { url: 'file:.data/dev.db' };
}

export const authSecret = () =>
  isProduction()
    ? required('BETTER_AUTH_SECRET', 'Production needs a random value of 32 characters or more.')
    : process.env.BETTER_AUTH_SECRET || DEV_SECRET;

const https = (host: string | undefined) => (host ? `https://${host}` : undefined);

/** The address people use. Links in mail, passkeys and Google sign-in belong to it. */
export function siteUrl(): string {
  const url = process.env.BETTER_AUTH_URL || https(process.env.VERCEL_PROJECT_PRODUCTION_URL);
  if (url) return new URL(url).origin;
  if (isProduction()) {
    throw new Error('BETTER_AUTH_URL is not set. Outside Vercel, production needs the public address of the site.');
  }
  return `http://localhost:${process.env.PORT || DEV_PORT}`;
}

/** The address that AI apps connect to. Their tokens are only good for this one. */
export const mcpUrl = () => `${siteUrl()}/mcp`;

/** Exact deployment addresses. A `*.vercel.app` pattern would trust every other project there. */
export function trustedOrigins(): string[] {
  const hosts = [process.env.VERCEL_PROJECT_PRODUCTION_URL, process.env.VERCEL_BRANCH_URL, process.env.VERCEL_URL];
  const origins = [siteUrl(), ...hosts.flatMap((h) => https(h) ?? [])];
  if (!isProduction()) origins.push('http://localhost:*', 'http://127.0.0.1:*');
  return [...new Set(origins)];
}

export function googleKeys(): { clientId: string; clientSecret: string } | null {
  const { GOOGLE_CLIENT_ID: clientId, GOOGLE_CLIENT_SECRET: clientSecret } = process.env;
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

export function mailKeys(): { apiKey: string; from: string } | null {
  const { RESEND_API_KEY: apiKey, MAIL_FROM: from } = process.env;
  return apiKey && from ? { apiKey, from } : null;
}

export const publicConfig = (): PublicConfig => ({ google: googleKeys() !== null, reset: mailKeys() !== null });
