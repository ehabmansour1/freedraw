/**
 * Takes the pictures of the README from the running app, into docs/. Everything
 * on them is made up.
 *
 *   npm run build && node scripts/serve-local.mjs 3200
 *   BASE_URL=http://localhost:3200 node scripts/pictures.mjs [name …]
 */
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { BASE, withPage } from '../tests/helpers/browser.mjs';

const docs = fileURLToPath(new URL('../docs/', import.meta.url));
mkdirSync(docs, { recursive: true });

const DESK = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5 };
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const pause = (page, ms = 700) => page.waitForTimeout(ms);
const webp = (input, name, width) => sharp(input).resize({ width, withoutEnlargement: true }).webp({ quality: 88 }).toFile(`${docs}${name}.webp`);

/** Theme and language are set before the page starts, like for somebody who chose them earlier. */
async function prepare(page, { theme = 'light', lang = 'ar' } = {}) {
  await page.addInitScript(([t, l]) => { localStorage.theme = t; localStorage.lang = l; }, [theme, lang]);
}

async function board(page, template, options) {
  await prepare(page, options);
  await page.goto(`${BASE}/new${template ? `?template=${template}` : ''}`);
  await page.waitForURL('**/d/*');
  await pause(page, 2000);
}

/** Puts pictures of one height next to each other, with paper between them. */
async function row(shots, name, { height, gap = 40, radius = 24 }) {
  const parts = await Promise.all(
    shots.map(async (shot) => {
      const { data, info } = await sharp(shot).resize({ height }).png().toBuffer({ resolveWithObject: true });
      const frame = Buffer.from(`<svg width="${info.width}" height="${height}"><rect width="100%" height="100%" rx="${radius}"/></svg>`);
      const edge = Buffer.from(`<svg width="${info.width}" height="${height}"><rect x="1.5" y="1.5" width="${info.width - 3}" height="${height - 3}" rx="${radius - 1.5}" fill="none" stroke="#adb5bd" stroke-width="3"/></svg>`);
      return { width: info.width, input: await sharp(data).composite([{ input: frame, blend: 'dest-in' }, { input: edge }]).png().toBuffer() };
    }),
  );
  let left = 0;
  const layers = parts.map(({ input, width }) => {
    const layer = { input, left, top: 0 };
    left += width + gap;
    return layer;
  });
  const sheet = sharp({ create: { width: left - gap, height, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } });
  await sheet.composite(layers).webp({ quality: 88 }).toFile(`${docs}${name}.webp`);
}

const PICTURES = {
  board: () =>
    withPage(DESK, async (page) => {
      await board(page, 'workflow');
      await page.keyboard.press('2');
      await pause(page);
      await webp(await page.screenshot(), 'board', 1800);
      await page.keyboard.press('Shift+L');
      await pause(page, 900);
      await webp(await page.screenshot(), 'board-en', 1800);
    }),

  themes: async () => {
    const shots = await Promise.all(
      ['light', 'dark', 'chalk'].map((theme) =>
        withPage({ viewport: { width: 760, height: 520 }, deviceScaleFactor: 2 }, async (page) => {
          await board(page, 'mindmap', { theme });
          await page.keyboard.press('Alt+z');
          await page.keyboard.press('1');
          await pause(page, 900);
          return page.screenshot();
        }),
      ),
    );
    await row(shots, 'themes', { height: 640, gap: 30, radius: 18 });
  },

  phone: () =>
    withPage(PHONE, async (page) => {
      await prepare(page);
      await page.goto(`${BASE}/`);
      await pause(page, 1800);
      const home = await page.screenshot();
      for (const id of ['week', 'swot', 'kanban', 'lesson', 'cornell']) await board(page, id);
      const open = await page.screenshot();
      await page.goto(`${BASE}/boards`);
      await pause(page, 1500);
      await row([home, open, await page.screenshot()], 'phone', { height: 1200, gap: 50, radius: 44 });
    }),

  boards: () =>
    withPage(DESK, async (page) => {
      for (const id of ['decision', 'journey', 'timeline', 'orgchart', 'kanban', 'swot', 'mindmap', 'workflow']) await board(page, id);
      await page.goto(`${BASE}/boards`);
      await pause(page, 1500);
      await webp(await page.screenshot(), 'boards', 1600);
    }),

  export: () =>
    withPage(DESK, async (page) => {
      await board(page, 'journey');
      await page.keyboard.press('ControlOrMeta+Shift+E');
      await pause(page, 1200);
      await webp(await page.screenshot(), 'export', 1600);
    }),

  diagram: () =>
    withPage(DESK, async (page) => {
      await board(page);
      await page.getByRole('button', { name: 'مخطط من نص' }).click();
      await page.getByRole('group', { name: 'أمثلة' }).getByRole('button').first().click();
      await pause(page, 1500);
      await webp(await page.screenshot(), 'diagram', 1600);
    }),

  present: () =>
    withPage(DESK, async (page) => {
      await board(page, 'workflow');
      await page.keyboard.press('Shift+P');
      await pause(page, 1500);
      await page.keyboard.press('Space');
      await pause(page, 1500);
      await page.mouse.move(720, 450);
      await pause(page, 500);
      await webp(await page.screenshot(), 'present', 1600);
    }),

  /** A person at work: a circle that straightens itself, a box, an arrow, then the other language. */
  demo: () =>
    withPage({ viewport: { width: 1280, height: 720 } }, async (page) => {
      await board(page);
      await page.addStyleTag({ content: `#hand{position:fixed;z-index:99999;width:22px;height:22px;pointer-events:none;margin:-2px 0 0 -3px}` });
      await page.evaluate(() => {
        const hand = document.createElement('div');
        hand.id = 'hand';
        hand.innerHTML = '<svg viewBox="0 0 22 22"><path d="M3 2l15 8-6.500 1.500L8 18z" fill="#1e1e1e" stroke="#fff" stroke-width="1.500" stroke-linejoin="round"/></svg>';
        document.body.append(hand);
        addEventListener('pointermove', (e) => { hand.style.left = `${e.clientX}px`; hand.style.top = `${e.clientY}px`; }, true);
      });
      const frames = [];
      const shoot = async (delay = 90) => frames.push({ png: await page.screenshot(), delay });
      const hold = async (ms) => { await pause(page, 120); await shoot(ms); };
      const path = async (points, every = 2) => {
        for (let i = 0; i < points.length; i++) {
          await page.mouse.move(...points[i]);
          if (i % every === 0) await shoot();
        }
      };
      const line = (a, b, n = 8) => Array.from({ length: n + 1 }, (_, i) => [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n]);
      const drag = async (a, b, n) => { await page.mouse.move(...a); await shoot(); await page.mouse.down(); await path(line(a, b, n)); await page.mouse.up(); };
      const type = async (text) => { for (const letter of text) { await page.keyboard.type(letter); await shoot(110); } };

      await page.mouse.move(800, 330);
      await hold(700);
      // A shaky circle, and the pen stays where it is.
      await page.keyboard.press('p');
      const ring = Array.from({ length: 34 }, (_, i) => {
        const a = -Math.PI / 2 + (i / 32) * 2 * Math.PI;
        const r = 84 + 6 * Math.sin(3 * a) + 4 * Math.cos(5 * a);
        return [760 + r * Math.cos(a), 330 + r * Math.sin(a)];
      });
      await page.mouse.move(...ring[0]);
      await page.mouse.down();
      await path(ring);
      await pause(page, 900);
      await shoot(800);
      await page.mouse.up();
      await page.keyboard.press('v');
      await page.keyboard.press('Escape');
      await page.mouse.click(760, 246);
      await page.keyboard.press('Enter');
      await type('فكرة');
      await page.keyboard.press('Tab');
      await page.keyboard.press('Control+Enter');
      await hold(400);

      await page.keyboard.press('r');
      await drag([290, 260], [490, 400], 12);
      await page.keyboard.press('Enter');
      await type('نرسمها معًا');
      await page.keyboard.press('Control+Enter');
      await hold(300);
      const ready = page.getByRole('button', { name: 'جاهز' }).or(page.getByRole('radio', { name: 'جاهز' })).first();
      const target = await ready.boundingBox();
      await path(line([490, 400], [target.x + target.width / 2, target.y + target.height / 2], 8));
      await ready.click({ force: true });
      await hold(500);
      await page.keyboard.press('a');
      await path(line([900, 200], [690, 330], 6));
      await drag([690, 330], [478, 330], 12);
      await page.keyboard.press('Escape');
      await page.keyboard.press('Escape');
      await hold(1500);
      await page.keyboard.press('Shift+L');
      for (let i = 0; i < 5; i++) await shoot(60);
      await hold(1800);

      const { width, height } = await sharp(frames[0].png).metadata();
      const small = await Promise.all(frames.map(({ png }) => sharp(png).resize({ width: 800 }).png().toBuffer()));
      await sharp(small, { join: { animated: true } })
        .gif({ delay: frames.map((f) => f.delay), loop: 0, effort: 8, colours: 64, interFrameMaxError: 4 })
        .toFile(`${docs}demo.gif`);
      console.log(`demo: ${frames.length} frames of ${width}x${height}`);
    }),
};

const names = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(PICTURES);
await Promise.all(names.map((name) => PICTURES[name]().then(() => console.log('✓', name), (e) => { console.error('✗', name, e.message); process.exitCode = 1; })));
