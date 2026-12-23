/**
 * Opens the installed Chrome headless for local checks and never lets more than
 * three run at once on this machine. Localhost only.
 */
import { chromium } from '@playwright/test';
import { mkdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const SLOTS = 3;
const STALE = 4 * 60_000;

async function slot() {
  for (;;) {
    for (let i = 0; i < SLOTS; i++) {
      const dir = join(tmpdir(), `freedraw-browser-${i}`);
      try {
        mkdirSync(dir);
        return () => rmSync(dir, { recursive: true, force: true });
      } catch {
        try {
          if (Date.now() - statSync(dir).mtimeMs > STALE) rmSync(dir, { recursive: true, force: true });
        } catch {
          /* freed meanwhile */
        }
      }
    }
    await new Promise((r) => setTimeout(r, 400));
  }
}

/** withPage({viewport, locale, …context options}, async (page, context) => …) */
export async function withPage(options, fn) {
  const release = await slot();
  let browser;
  try {
    browser = await chromium.launch({ channel: 'chrome', headless: true });
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ar', ...options });
    const page = await context.newPage();
    const problems = [];
    page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
    page.on('console', (m) => m.type() === 'error' && problems.push(`console: ${m.text()}`));
    const result = await fn(page, context);
    if (problems.length) console.log([...new Set(problems)].slice(0, 20).join('\n'));
    return result;
  } finally {
    await browser?.close();
    release();
  }
}

export const BASE = process.env.BASE_URL ?? 'http://localhost:3100';
