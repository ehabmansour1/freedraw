import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import type { El, FileData, Lang, Scene, Theme } from '@/engine/types';
import { exportHtml } from '@/export/html';
import { expectOnBoard } from './helpers';

/* PDF files as boards, and the page that the HTML export writes. */

const choose = (page: Page, name: string, buffer: Buffer) =>
  page.locator('input[type=file]').setInputFiles({ name, mimeType: 'application/pdf', buffer });

/** What this device keeps of the open board, read past the app. */
const stored = (page: Page) =>
  page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve) => (indexedDB.open('freedraw').onsuccess = (e) => resolve((e.target as IDBOpenDBRequest).result)));
    const all = <T,>(name: string) => new Promise<T[]>((resolve) => (db.transaction(name).objectStore(name).getAll().onsuccess = (e) => resolve((e.target as IDBRequest<T[]>).result)));
    const [elements, files] = [await all<El>('elements'), await all<Omit<FileData, 'id' | 'dataUrl'> & { bytes: Uint8Array<ArrayBuffer> }>('files')];
    db.close();
    return { elements, files: files.map(({ mime, w, h, bytes }) => ({ mime, w, h, size: bytes.length })) };
  });

/** How dark the first stored picture is, square by square, on a sheet of 60 × 80. The other picture, if there is one, is given as base64. */
const darkness = (page: Page, png?: string) =>
  page.evaluate(async (png) => {
    let blob: Blob;
    if (png) blob = await (await fetch(`data:image/png;base64,${png}`)).blob();
    else {
      const db = await new Promise<IDBDatabase>((resolve) => (indexedDB.open('freedraw').onsuccess = (e) => resolve((e.target as IDBOpenDBRequest).result)));
      const [file] = await new Promise<{ mime: string; bytes: Uint8Array<ArrayBuffer> }[]>((resolve) => (db.transaction('files').objectStore('files').getAll().onsuccess = (e) => resolve((e.target as IDBRequest).result)));
      db.close();
      blob = new Blob([file.bytes], { type: file.mime });
    }
    const picture = await createImageBitmap(blob, { resizeWidth: 600, resizeHeight: 800, resizeQuality: 'high' });
    const ctx = new OffscreenCanvas(600, 800).getContext('2d')!;
    ctx.drawImage(picture, 0, 0);
    const { data } = ctx.getImageData(0, 0, 600, 800);
    const out = Array<number>(60 * 80).fill(0);
    for (let y = 0; y < 800; y++) for (let x = 0; x < 600; x++) out[Math.floor(y / 10) * 60 + Math.floor(x / 10)] += (255 - data[(y * 600 + x) * 4 + 1]) / 25_500;
    return out;
  }, png);

/** 1 when two pictures have their ink in the same places. */
function likeness(a: number[], b: number[]): number {
  const mean = (v: number[]) => v.reduce((s, n) => s + n, 0) / v.length;
  const [ma, mb] = [mean(a), mean(b)];
  const sum = (f: (i: number) => number) => a.reduce((s, _, i) => s + f(i), 0);
  return sum((i) => (a[i] - ma) * (b[i] - mb)) / Math.sqrt(sum((i) => (a[i] - ma) ** 2) * sum((i) => (b[i] - mb) ** 2));
}

/** A small PDF file from its objects, the first of which is the catalogue. */
function pdf(objects: string[], trailer = ''): Buffer {
  let text = '%PDF-1.5\n';
  const at = objects.map((body, i) => {
    const from = text.length;
    text += `${i + 1} 0 obj\n${body}\nendobj\n`;
    return `${String(from).padStart(10, '0')} 00000 n \n`;
  });
  return Buffer.from(
    `${text}xref\n0 ${at.length + 1}\n0000000000 65535 f \n${at.join('')}trailer\n<< /Size ${at.length + 1} /Root 1 0 R ${trailer} >>\nstartxref\n${text.length}\n%%EOF\n`,
    'latin1',
  );
}
const stream = (dict: string, body: string) => `<< ${dict} /Length ${body.length} >>\nstream\n${body}\nendstream`;

/** Eight rows of eight black dots, the way a fax machine sends them: most scanned books look like this inside. */
const BLACK = `001${'00110101'}${'000101'}${'11'.repeat(7)}${'000000000001'.repeat(2)}`;
const SCAN = [
  '<< /Type /Catalog /Pages 2 0 R >>',
  '<< /Type /Pages /Count 1 /Kids [3 0 R] >>',
  '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Resources << /XObject << /Scan 5 0 R >> >> /Contents 4 0 R >>',
  stream('', 'q 300 0 0 400 0 0 cm /Scan Do Q'),
  stream(
    '/Type /XObject /Subtype /Image /Width 8 /Height 8 /ColorSpace /DeviceGray /BitsPerComponent 1 /Filter /CCITTFaxDecode /DecodeParms << /K -1 /Columns 8 /Rows 8 >>',
    String.fromCharCode(...BLACK.padEnd(56, '0').match(/.{8}/g)!.map((byte) => parseInt(byte, 2))),
  ),
];

test('an Arabic PDF opens as pages that look like the original', async ({ page }) => {
  await page.setViewportSize({ width: 600, height: 800 });
  const font = readFileSync('public/fonts/tajawal-arabic-400-normal.woff2').toString('base64');
  const lines = ['ورقة عمل: المُستطيلُ والمُربّعُ', 'احسب محيط المستطيل إذا كان طوله ١٢ سم', 'ثم اكتب خطوات الحل كاملةً في الصندوق', 'لا تنسَ وحدة القياس'];
  await page.setContent(
    `<style>@font-face{font-family:Paper;src:url(data:font/woff2;base64,${font})}@page{size:600px 800px;margin:0}` +
      `body{margin:0;font:30px/1.9 Paper}section{box-sizing:border-box;height:800px;padding:40px;break-after:page}</style>` +
      Array.from({ length: 32 }, (_, i) => `<section dir="rtl">${lines.map((line) => `<p>${line}</p>`).join('')}<p>${i ? 'صفحة أخرى' : ''}</p></section>`).join(''),
  );
  await page.evaluate(() => document.fonts.ready);
  const original = (await page.screenshot()).toString('base64');
  const file = await page.pdf({ preferCSSPageSize: true, printBackground: true });

  const loaded: string[] = [];
  page.on('request', (request) => /pdf|\.wasm/.test(request.url()) && loaded.push(request.url()));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/open');
  await expect(page.getByRole('button', { name: 'اختيار ملف' })).toBeVisible();
  expect(loaded, 'the reader waits for the first PDF').toEqual([]);

  await choose(page, 'درس.pdf', file);
  await page.waitForURL('**/d/*', { timeout: 40_000 });
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('درس');
  await expect(page.getByText(/بقيت صفحتان من الملف/).first()).toBeAttached();

  await expect.poll(async () => (await stored(page)).elements.length).toBe(60);
  const { elements, files } = await stored(page);
  expect(elements.every((el) => el.locked)).toBe(true);
  // All pages but the first are the same picture, which is kept once.
  expect(files).toHaveLength(2);
  for (const f of files) {
    expect(Math.min(f.w, f.h)).toBeGreaterThan(1_500);
    expect(f.size).toBeLessThanOrEqual(1024 * 1024);
  }
  const drawn = await darkness(page);
  const [first, blank] = [await darkness(page, original), drawn.map(() => 0)];
  expect(Math.max(...first)).toBeGreaterThan(0.2);
  expect(drawn).not.toEqual(blank);
  expect(likeness(first, drawn)).toBeGreaterThan(0.9);
  await expectOnBoard(page, 'صفحة 30');
});

test('scanned pages are not empty, under the policy of the published site @smoke', async ({ page }) => {
  // The development server allows eval, and with it WebAssembly. The published site does not.
  await page.route('**/pdf.worker*', async (route) => {
    const response = await route.fetch();
    const policy = response.headers()['content-security-policy']?.replace(" 'unsafe-eval'", '');
    await route.fulfill({ response, headers: { ...response.headers(), ...(policy && { 'content-security-policy': policy }) } });
  });
  await page.goto('/open');
  await choose(page, 'scan.pdf', pdf(SCAN));
  await page.waitForURL('**/d/*');
  await expect.poll(async () => (await stored(page)).files.length).toBe(1);
  const dark = await darkness(page);
  // The scan covers the lower left quarter.
  expect([dark[60 * 60 + 15], dark[60 * 20 + 15], dark[60 * 60 + 45]].map(Math.round)).toEqual([1, 0, 0]);
});

test('a protected and a damaged PDF say what is wrong', async ({ page }) => {
  const key = `<${'5a'.repeat(32)}>`;
  await page.goto('/open');
  await choose(page, 'secret.pdf', pdf([...SCAN, `<< /Filter /Standard /V 1 /R 2 /O ${key} /U ${key} /P -44 >>`], `/Encrypt 6 0 R /ID [${key} ${key}]`));
  await expect(page.getByRole('heading', { name: 'تعذّر فتح الملف' })).toBeVisible();
  await expect(page.getByText(/محمي بكلمة مرور/).first()).toBeVisible();
  await choose(page, 'half.pdf', Buffer.from('%PDF-1.7\nnothing more'));
  await expect(page.getByText(/ملف PDF هذا تالف/).first()).toBeVisible();
});

/** Three steps: the first two are connected, the third stands alone. */
function steps(): Scene {
  const base = {
    angle: 0, stroke: '#1e1e1e', fill: '#a5d8ff', fillStyle: 'none', strokeWidth: 2, strokeStyle: 'solid', roughness: 1, opacity: 100, seed: 5, groups: [], frame: null,
    locked: false, link: null, version: 1, nonce: 0, updated: 0, deleted: false,
  } as const;
  const box = (id: string, x: number, y: number): El => ({
    ...base, groups: [], id, x, y, w: 200, h: 100, z: `a${id}`, type: 'shape', kind: 'rect', title: { ar: `خطوة ${id}`, en: `Step ${id}` }, body: { ar: '', en: '' }, font: 'hand',
    fontSize: 24, align: 'center', status: null, badge: null,
  });
  const end = (id: string) => ({ id, fx: 0.5, fy: 0.5 });
  const arrow: El = {
    ...base, groups: [], id: 'l', x: 0, y: 0, w: 400, h: 0, z: 'b0', type: 'line', pts: [0, 0, 400, 0], kind: 'flow', routing: 'straight', bend: 0, startHead: 'none', endHead: 'arrow',
    start: end('1'), end: end('2'), label: { ar: 'ثم', en: 'then' }, labelAt: 0.5, fontSize: 16,
  };
  return {
    format: 'freedraw', v: 1, title: 'خطوات', settings: { baseLang: 'ar', paper: 'dots', statusNames: {} }, files: {},
    elements: [box('1', 500, 0), box('2', 0, 0), box('3', 0, 300), arrow],
  };
}

for (const pointer of ['mouse', 'finger'] as const) {
  test(`in the exported page the ${pointer} brings out the lines of a step`, async ({ browser }) => {
    const context = await browser.newContext(pointer === 'finger' ? { hasTouch: true, isMobile: true, viewport: { width: 420, height: 800 } } : {});
    const page = await context.newPage();
    // From nowhere but this one answer: the page asks for nothing else.
    const asked: string[] = [];
    let html = '';
    await page.route('**/*', (route) => {
      asked.push(route.request().url());
      return route.fulfill({ contentType: 'text/html', body: html });
    });
    const visit = async (lang: Lang, theme: Theme) => {
      html = await (await exportHtml(steps(), { lang, theme })).text();
      await page.goto('https://board.example/?view=all');
    };
    const width = (lang: Lang) => page.locator(`#draw-${lang} [data-ends] path[stroke]`).first().evaluate((path) => parseFloat(getComputedStyle(path).strokeWidth));
    const point = async (lang: Lang, step: number | null) => {
      // The corner of the box, where nothing is drawn. The third step has no lines.
      const at = step === null ? null : await page.locator(`#draw-${lang} text`, { hasText: `${step}` }).first().boundingBox();
      const [x, y] = at ? [at.x + at.width / 2, at.y - 8] : [8, 400];
      await (pointer === 'mouse' ? page.mouse.move(x, y) : page.touchscreen.tap(x, y));
    };
    for (const theme of ['light', 'dark', 'chalk'] as const) {
      await visit('ar', theme);
      for (const lang of ['ar', 'en'] as const) {
        await page.getByRole('button', { name: lang === 'ar' ? 'العربية' : 'English' }).click();
        await expect.poll(() => width(lang)).toBe(2);
        for (const step of [1, 2]) {
          await expect(async () => {
            await point(lang, step);
            expect(await width(lang)).toBeCloseTo(3.6);
          }).toPass({ timeout: 5_000 });
          await point(lang, step === 1 ? 3 : null);
          expect(await width(lang)).toBe(2);
        }
      }
    }
    expect(asked.filter((url) => !url.startsWith('https://board.example/'))).toEqual([]);
    await context.close();
  });
}
