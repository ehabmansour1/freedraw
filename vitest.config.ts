import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  // Many tests work on a real database file, which takes its time on a busy computer.
  test: { environment: 'node', include: ['tests/unit/**/*.test.ts'], testTimeout: 20_000, hookTimeout: 30_000 },
});
