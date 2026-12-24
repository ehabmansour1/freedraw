/**
 * The font of the interface. Thmanyah may be used on the site, but its files may
 * not lie in a public repository. So they wait in the database of the site:
 *
 *   npx tsx scripts/ui-font.ts <folder>   puts the files of that folder there, once. Needs
 *                                         TURSO_DATABASE_URL and TURSO_AUTH_TOKEN of the site
 *   npx tsx scripts/ui-font.ts            fetches them, a part of `npm run vercel-build`
 *
 * A build without them writes the interface in IBM Plex Sans Arabic.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { inArray, sql } from 'drizzle-orm';
import { UI_FONT_FILES, UI_FONT_FOLDER } from '../src/app/ui-font/files';
import { closeDb, getDb } from '../src/server/db';
import { databaseConfig } from '../src/server/env';
import { runMigrations } from '../src/server/migrate';
import { siteFile } from '../src/server/schema';

const isFont = (data: Buffer) => data.subarray(0, 4).toString('latin1') === 'wOF2';

async function keep(folder: string) {
  const files = UI_FONT_FILES.map((name) => ({ name, data: readFileSync(join(folder, name)) }));
  for (const { name, data } of files) if (!isFont(data)) throw new Error(`${name} is not a WOFF2 file.`);
  await runMigrations();
  const db = await getDb();
  await db.insert(siteFile).values(files).onConflictDoUpdate({ target: siteFile.name, set: { data: sql`excluded.data` } });
  const { url } = databaseConfig();
  console.log(`${files.length} files are in the database (${url.startsWith('file:') ? url : 'remote'}). The next build with it uses them.`);
}

async function fetchFiles() {
  const db = await getDb();
  // A preview may be built before the production build has made the table.
  const [table] = await db.all<{ name: string }>(sql`SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'site_file'`);
  const files = table ? await db.select().from(siteFile).where(inArray(siteFile.name, UI_FONT_FILES)) : [];
  if (files.length < UI_FONT_FILES.length) return console.log('No interface font in the database: this build uses IBM Plex Sans Arabic.');
  mkdirSync(UI_FONT_FOLDER, { recursive: true });
  for (const { name, data } of files) {
    if (!isFont(data)) throw new Error(`${name} in the database is not a WOFF2 file.`);
    writeFileSync(join(UI_FONT_FOLDER, name), data);
  }
  console.log('The interface font is ready for the build.');
}

const folder = process.argv[2];

(folder ? keep(folder) : fetchFiles()).then(closeDb).catch((error: unknown) => {
  // The message of a failed query is the query with everything in it, here whole fonts. The reason is its cause.
  const reason = error instanceof Error && error.cause instanceof Error ? error.cause : error;
  console.error(`The interface font: ${reason instanceof Error ? reason.message : String(reason)}`);
  process.exit(1);
});
