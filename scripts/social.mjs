/**
 * Draws the picture that messengers show next to a link to the site, with the
 * app's own engine, into src/app/opengraph-image.png.
 *
 *   node scripts/social.mjs
 */
import { chromium } from '@playwright/test';
import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const W = 1200;
const H = 630;

const bi = (ar = '') => ({ ar, en: '' });
const base = {
  stroke: '#1e1e1e', fill: '#ffffff', fillStyle: 'hachure', strokeWidth: 2.6, strokeStyle: 'solid', roughness: 1, opacity: 100,
  angle: 0, seed: 1, groups: [], frame: null, locked: false, link: null, z: 'a0', version: 1, nonce: 1, updated: 0, deleted: false,
};
const words = { font: 'hand', align: 'center' };
const text = (id, y, size, ar, extra) => ({
  ...base, ...words, type: 'text', id, x: 150, y, w: 900, h: size * 1.6, text: bi(ar), fontSize: size, autoWidth: false, underline: false, fillStyle: 'none', ...extra,
});
const shape = (id, x, y, w, h, ar, extra) => ({
  ...base, ...words, type: 'shape', id, x, y, w, h, kind: 'rect', title: bi(ar), body: bi(), fontSize: 60, status: null, badge: null, ...extra,
});
const arrow = (id, from, to, bend, seed) => ({
  ...base, type: 'line', id, x: 0, y: 0, w: 1, h: 1, pts: [0, 0, 1, 1], kind: 'flow', routing: 'curve', bend, startHead: 'none', endHead: 'arrow',
  start: from, end: to, label: bi(), labelAt: 0.5, fontSize: 18, seed, strokeWidth: 3.2,
});

/** One quick stroke under the name, from right to left like the writing. */
const swash = () => {
  const pts = [];
  for (let i = 0; i <= 48; i++) {
    const t = i / 48;
    pts.push(640 * (1 - t), Math.sin(t * Math.PI) * 14 - t * 12, 0.25 + Math.sin(t ** 0.7 * Math.PI) * 0.65);
  }
  return { ...base, type: 'pen', id: 'swash', x: 280, y: 376, w: 640, h: 30, mode: 'pen', pts, stroke: '#1971c2', strokeWidth: 13 };
};

const scene = {
  format: 'freedraw', v: 1, title: 'رسم حُر', files: {},
  settings: { baseLang: 'ar', paper: 'dots', statusNames: {} },
  elements: [
    shape('idea', 884, 44, 236, 124, 'فكرة', { fill: '#a5d8ff', stroke: '#1971c2', seed: 4 }),
    shape('plan', 84, 38, 250, 140, 'مخطط', { kind: 'ellipse', fill: '#ffec99', stroke: '#f08c00', seed: 9 }),
    shape('talk', 84, 452, 236, 124, 'نقاش', { kind: 'speech', fill: '#fcc2d7', stroke: '#c2255c', seed: 13 }),
    shape('done', 882, 462, 240, 124, 'إنجاز', { fill: '#b2f2bb', stroke: '#2f9e44', seed: 21 }),
    arrow('l1', { id: 'idea', fx: 0, fy: 0.5 }, { id: 'plan', fx: 1, fy: 0.5 }, 26, 3),
    arrow('l2', { id: 'plan', fx: 0.34, fy: 1 }, { id: 'talk', fx: 0.4, fy: 0 }, 22, 5),
    arrow('l3', { id: 'talk', fx: 1, fy: 0.5 }, { id: 'done', fx: 0, fy: 0.5 }, 26, 7),
    text('name', 82, 196, 'رسم حُر'),
    swash(),
    text('line', 408, 60, 'سبورة عربية بخط اليد'),
  ],
};

const { outputFiles } = await build({
  stdin: {
    contents: `import { sceneToSvg } from '@/engine/svg';
      import { loadFonts } from '@/engine/text';
      window.draw = async (scene, box) => { await loadFonts(); return sceneToSvg(scene, { lang: 'ar', theme: 'light', box, padding: 0 }); };`,
    resolveDir: root,
    loader: 'ts',
  },
  tsconfig: `${root}tsconfig.json`,
  bundle: true,
  write: false,
  format: 'iife',
  target: 'es2022',
});

const browser = await chromium.launch({ channel: process.env.CI ? undefined : 'chrome' });
const page = await browser.newPage({ viewport: { width: W, height: H } });
const site = 'https://freedraw.invalid/';
await page.route(`${site}**`, (route) => {
  const path = new URL(route.request().url()).pathname;
  if (path.startsWith('/fonts/')) return route.fulfill({ body: readFileSync(`${root}public${path}`) });
  const css = readFileSync(`${root}src/app/fonts.css`, 'utf8');
  return route.fulfill({ contentType: 'text/html', body: `<meta charset="utf-8"><style>${css}body{margin:0}svg{display:block}</style>` });
});
await page.goto(site);
await page.addScriptTag({ content: outputFiles[0].text });
await page.evaluate(
  async ([drawing, w, h]) => {
    document.body.innerHTML = await window.draw(drawing, { x: 0, y: 0, w, h });
    await document.fonts.ready;
  },
  [scene, W, H],
);
writeFileSync(`${root}src/app/opengraph-image.png`, await page.screenshot());
writeFileSync(`${root}src/app/opengraph-image.alt.txt`, 'رسم حُر: سبورة عربية بخط اليد، وحولها مخطط مرسوم من فكرة إلى إنجاز\n');
await browser.close();
