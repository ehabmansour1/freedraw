import { defineConfig } from 'drizzle-kit';

/** Only used by `npm run db:generate`; migrations run through scripts/migrate.ts. */
export default defineConfig({
  dialect: 'turso',
  schema: ['./src/server/schema.ts', './src/server/schema-oauth.ts'],
  out: './drizzle',
  dbCredentials: { url: 'file:.data/dev.db' },
});
