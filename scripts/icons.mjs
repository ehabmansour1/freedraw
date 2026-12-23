/**
 * Makes every icon of the app from public/logo.svg, in the installed Chrome.
 *
 *   node scripts/icons.mjs
 *
 * Run it again after the logo changed, and commit the result.
 */
import { chromium } from '@playwright/test';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const logo = readFileSync(`${root}public/logo.svg`, 'utf8');
/** In the order of the file: paper, dots, frame, letter. */
const [paper, dots, frame, letter] = logo.match(/<path[^>]+>/g);

const INK = '#1e1e1e';
const BLUE = '#1971c2';

const svg = (view, inside) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${view}">${inside}</svg>`;

/** A square of the given size around the middle of the letter, which is not the middle of the frame. */
const aroundLetter = (size) => `${57.6 - size / 2} ${52.5 - size / 2} ${size} ${size}`;

/** Dotted paper to the very edge, for shapes that the phone cuts out itself. */
const sheet = (size) =>
  `<defs><pattern id="d" width="19" height="19" patternUnits="userSpaceOnUse" patternTransform="translate(2 1.5)">
    <circle cx="9.5" cy="9.5" r="1.5" fill="#ced4da"/></pattern></defs>
  <rect x="${57.6 - size / 2}" y="${52.5 - size / 2}" width="${size}" height="${size}" fill="#fff"/>
  <rect x="${57.6 - size / 2}" y="${52.5 - size / 2}" width="${size}" height="${size}" fill="url(#d)"/>`;

const full = svg('0 0 100 100', paper + dots + frame + letter);
/** Dots only blur the smallest sizes. */
const tiny = svg('3 3 97 97', paper + frame + letter);
const onSheet = (size) => svg(aroundLetter(size), sheet(size) + letter);

const stroke = (d) =>
  `<path fill="none" stroke="${INK}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" d="${d}"/>`;
const shortcut = (inside) => svg('0 0 100 100', `<circle cx="50" cy="50" r="50" fill="#e7f5ff"/>${inside}`);

/** file, size, picture */
const PNG = [
  ['public/icons/icon-192.png', 192, full],
  ['public/icons/icon-512.png', 512, full],
  // The phone may cut everything outside a circle of 80%: the letter ends well inside it.
  ['public/icons/maskable-512.png', 512, onSheet(132)],
  ['public/icons/monochrome-512.png', 512, svg(aroundLetter(132), letter.replaceAll(BLUE, '#000'))],
  ['src/app/apple-icon.png', 180, onSheet(112)],
  [
    'public/icons/new-96.png',
    96,
    shortcut(stroke('M50.3 27.5C49.6 42 50.4 58 49.8 72.8M27.4 50.4C42 49.4 58 50.6 72.7 49.7').replace(INK, BLUE)),
  ],
  [
    'public/icons/boards-96.png',
    96,
    shortcut(
      stroke('M27 29.5C33 28.8 39 29.4 45.5 28.9C46 34 45.3 39 45.7 44.8C39 45.4 33 44.7 27.3 45.2C26.8 40 27.4 35 27 29.5Z') +
        stroke('M55.5 29.2C61 28.7 67 29.5 72.8 28.8C73.3 34 72.6 40 73 45C67 45.5 61 44.8 55.2 45.3C54.8 40 55.8 34 55.5 29.2Z') +
        stroke('M27.2 55.4C33 54.8 39 55.5 45.6 55C46.1 60 45.3 66 45.8 71C39 71.6 33 70.9 27.1 71.4C26.7 66 27.5 60 27.2 55.4Z') +
        `<path fill="${BLUE}" fill-opacity=".3" stroke="${BLUE}" stroke-width="6" stroke-linejoin="round" d="M55.3 55.2C61 54.7 67 55.6 72.9 54.9C73.4 60 72.5 66 73 71.1C67 71.7 61 70.8 55.4 71.3C55 66 55.7 60 55.3 55.2Z"/>`,
    ),
  ],
];

const browser = await chromium.launch({ channel: process.env.CI ? undefined : 'chrome' });
const page = await browser.newPage();

async function draw(size, picture) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<style>html,body{margin:0;background:none}svg{display:block;width:${size}px;height:${size}px;overflow:visible}</style>${picture}`,
  );
  return page.screenshot({ omitBackground: true });
}

/** An .ico file is a small table of contents followed by PNG files. */
function ico(images) {
  const head = Buffer.alloc(6 + images.length * 16);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(images.length, 4);
  let offset = head.length;
  images.forEach(({ size, data }, i) => {
    const at = 6 + i * 16;
    head.writeUInt8(size, at);
    head.writeUInt8(size, at + 1);
    head.writeUInt16LE(1, at + 4);
    head.writeUInt16LE(32, at + 6);
    head.writeUInt32LE(data.length, at + 8);
    head.writeUInt32LE(offset, at + 12);
    offset += data.length;
  });
  return Buffer.concat([head, ...images.map((image) => image.data)]);
}

mkdirSync(`${root}public/icons`, { recursive: true });
for (const [file, size, picture] of PNG) writeFileSync(root + file, await draw(size, picture));

const small = [];
for (const size of [16, 32, 48]) small.push({ size, data: await draw(size, size < 48 ? tiny : full) });
writeFileSync(`${root}src/app/favicon.ico`, ico(small));
copyFileSync(`${root}public/logo.svg`, `${root}src/app/icon.svg`);

await browser.close();
