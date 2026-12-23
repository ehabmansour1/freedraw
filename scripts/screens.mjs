/**
 * Takes the pictures of the app that browsers show in their install dialog,
 * into public/screens. They are real: the script opens some of the templates as
 * files, like anybody could, and photographs the pages.
 *
 *   BASE_URL=http://localhost:3000 node scripts/screens.mjs
 */
import { build } from 'esbuild';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { BASE, withPage } from '../tests/helpers/browser.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const BOARDS = ['orgchart', 'week', 'mindmap', 'swot', 'kanban', 'timeline', 'cornell', 'decision'];

const { outputFiles } = await build({
  stdin: { contents: `export { TEMPLATES } from '@/templates';`, resolveDir: root, loader: 'ts' },
  tsconfig: `${root}tsconfig.json`,
  bundle: true,
  write: false,
  format: 'iife',
  globalName: 'lib',
  target: 'es2022',
});

const files = await withPage({}, async (page) => {
  // Any page of the app will do: the templates measure their texts, which needs its fonts.
  await page.goto(`${BASE}/offline`);
  await page.addScriptTag({ content: outputFiles[0].text });
  const scenes = await page.evaluate(
    (ids) =>
      Promise.all(
        ids.map(async (id) => {
          const template = window.lib.TEMPLATES.find((one) => one.id === id);
          return JSON.stringify({ ...(await template.build()), title: template.name.ar });
        }),
      ),
    BOARDS,
  );
  return scenes.map((scene, i) => ({ name: `${BOARDS[i]}.freedraw`, mimeType: 'application/json', buffer: Buffer.from(scene) }));
});

mkdirSync(`${root}public/screens`, { recursive: true });
const SIZES = {
  wide: { board: 'decision', viewport: { width: 1440, height: 900 } },
  // A board made for a sheet of paper fits a phone best.
  narrow: { board: 'cornell', viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
};
for (const [size, { board, ...options }] of Object.entries(SIZES)) {
  await withPage(options, async (page) => {
    const shoot = async (name) => {
      // Drawing, thumbnails and the entrance of the page take a moment.
      await page.waitForTimeout(3000);
      await page.addStyleTag({ content: 'nextjs-portal { display: none }' });
      await page.screenshot({ path: `${root}public/screens/${name}-${size}.png` });
    };
    // The one in the picture comes last and is the first in the list.
    const own = (file) => file.name === `${board}.freedraw`;
    for (const file of [...files.filter((one) => !own(one)), files.find(own)]) {
      await page.goto(`${BASE}/open`);
      await page.setInputFiles('input[type=file]', file);
      await page.waitForURL('**/d/*');
      // Thumbnails are made while a board is open.
      await page.waitForTimeout(1500);
    }
    await shoot('board');
    await page.goto(`${BASE}/boards`);
    await shoot('boards');
  });
}
