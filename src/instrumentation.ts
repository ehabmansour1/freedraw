/**
 * Creates and updates the local database when the server starts, so a fresh
 * clone runs with `npm run dev` alone. Deployments migrate while they build.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs' && process.env.NODE_ENV !== 'production') {
    const { runMigrations } = await import('./server/migrate');
    await runMigrations();
  }
}
