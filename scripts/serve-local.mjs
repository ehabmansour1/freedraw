/**
 * Serves the production build against a database of its own, for checks that
 * only make sense on a real build:  npm run build && node scripts/serve-local.mjs [port]
 */
import { spawnSync } from 'node:child_process';

const port = process.argv[2] ?? '3200';
const env = {
  FREEDRAW_DB: 'file:.data/local-production.db',
  BETTER_AUTH_SECRET: 'only-for-checks-on-this-computer-0123456789',
  BETTER_AUTH_URL: `http://localhost:${port}`,
  ...process.env,
};
const run = (command) => {
  const { status } = spawnSync(command, { stdio: 'inherit', shell: true, env });
  if (status) process.exit(status);
};
run('npx tsx scripts/migrate.ts');
run(`npx next start -p ${port}`);
