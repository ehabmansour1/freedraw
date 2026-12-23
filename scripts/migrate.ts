/**
 * Brings the database up to date: `npm run db:migrate`, and the first half of
 * `npm run vercel-build`. Repeating it is harmless.
 */
import { closeDb } from '../src/server/db';
import { databaseConfig } from '../src/server/env';
import { runMigrations } from '../src/server/migrate';

/** A deployment without these would build fine and then fail on every request. */
function checkDeployment() {
  if (!process.env.VERCEL) return;
  const missing = ['TURSO_DATABASE_URL', 'TURSO_AUTH_TOKEN', 'BETTER_AUTH_SECRET'].filter((name) => !process.env[name]);
  if (missing.length) {
    throw new Error(
      `Missing environment variables for ${process.env.VERCEL_ENV ?? 'this deployment'}: ${missing.join(', ')}. ` +
        'Add them in the Vercel project settings (Production and Preview); see .env.example.',
    );
  }
}

async function main() {
  checkDeployment();
  // Previews share the production database, so an unmerged branch must not change it.
  if (process.env.VERCEL && process.env.VERCEL_ENV !== 'production') {
    console.log('Preview deployment: the database is left as it is.');
    return;
  }
  const { url } = databaseConfig();
  await runMigrations();
  await closeDb();
  console.log(`Database is up to date (${url.startsWith('file:') ? url : 'remote'}).`);
}

main().catch((error: unknown) => {
  const cause = error instanceof Error && error.cause instanceof Error ? ` ${error.cause.message}` : '';
  console.error(`Migration failed. ${error instanceof Error ? error.message : String(error)}${cause}`);
  process.exit(1);
});
