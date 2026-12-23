import { readFileSync } from 'node:fs';

/**
 * Names this deployment. The service worker and every page carry it, so a page
 * can tell whether the version that is waiting is newer than itself.
 */
export function buildId(): string {
  if (process.env.NODE_ENV !== 'production') return 'dev';
  if (process.env.VERCEL_DEPLOYMENT_ID) return process.env.VERCEL_DEPLOYMENT_ID;
  try {
    return readFileSync('.next/BUILD_ID', 'utf8').trim();
  } catch {
    return 'local';
  }
}
