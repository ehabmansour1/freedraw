/**
 * Takes the pictures of the README from the running app, into docs/. Everything
 * on them is made up.
 *
 *   npm run build && node scripts/serve-local.mjs 3200
 *   BASE_URL=http://localhost:3200 npx tsx scripts/pictures.mjs [name …]
 */
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { Helper } from '../tests/e2e/ai-kit.ts';
import { deleteAccount, newPerson, signUp } from '../tests/e2e/helpers.ts';
import { BASE, withPage } from '../tests/helpers/browser.mjs';

const docs = fileURLToPath(new URL('../docs/', import.meta.url));
mkdirSync(docs, { recursive: true });

const DESK = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5 };
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const pause = (page, ms = 700) => page.waitForTimeout(ms);
const webp = (input, name, width) => sharp(input).resize({ width, withoutEnlargement: true }).webp({ quality: 88 }).toFile(`${docs}${name}.webp`);

/** Theme and language are set before the page starts, like for somebody who chose them earlier. */
async function prepare(page, { theme = 'light', lang = 'ar' } = {}) {
  await page.addInitScript(([t, l]) => { if (origin !== 'null') { localStorage.theme = t; localStorage.lang = l; } }, [theme, lang]);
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

/** Somebody with an account and an AI app that may work on it. Both are gone afterwards. */
const withHelper = ({ email, ...options }, fn) =>
  withPage({ ...options, baseURL: BASE }, async (page, context) => {
    await prepare(page);
    await signUp(page, { ...newPerson(), ...(email && { email }) });
    try {
      return await fn(page, await Helper.connect(page, BASE, 'Assistant'), context);
    } finally {
      await deleteAccount(page);
    }
  });

/** Frames of one size as a small animation. */
async function gif(frames, name) {
  const small = await Promise.all(frames.map(({ png }) => sharp(png).resize({ width: 800 }).png().toBuffer()));
  await sharp(small, { join: { animated: true } })
    .gif({ delay: frames.map((f) => f.delay), loop: 0, effort: 8, colours: 64, interFrameMaxError: 4 })
    .toFile(`${docs}${name}.gif`);
  const { width, height } = await sharp(frames[0].png).metadata();
  console.log(`${name}: ${frames.length} frames of ${width}x${height}`);
}

const WIDE = 1160;
const HEADING = { type: 'text', text: { ar: 'طلب إجازة', en: 'Leave request' }, fontSize: 44, x: 640, y: 0, w: 340 };

/** What the person asks for, and what the app then calls. Every text has both languages, as the tools ask for. */
const LEAVE = [
  {
    ar: 'ارسم خطوات طلب الإجازة', en: 'Draw the steps of a leave request',
    calls: [['draw', {
      items: [
        { type: 'shape', ref: 'ask', shape: 'round', title: { ar: 'تقديم الطلب', en: 'Request' }, body: { ar: 'الموظف', en: 'Employee' }, x: 810, y: 100, w: 170, h: 100 },
        { type: 'shape', ref: 'days', title: { ar: 'مراجعة الرصيد', en: 'Days left?' }, body: { ar: 'شؤون الموظفين', en: 'Staff office' }, x: 540, y: 100, w: 170, h: 100 },
        { type: 'shape', ref: 'check', title: { ar: 'موافقة المدير', en: 'Approval' }, body: { ar: 'خلال يومين', en: 'Within two days' }, x: 270, y: 100, w: 170, h: 100 },
        { type: 'shape', ref: 'go', shape: 'round', title: { ar: 'تبدأ الإجازة', en: 'Leave starts' }, body: { ar: 'ويصل إشعار', en: 'With a notice' }, x: 0, y: 100, w: 170, h: 100 },
        { type: 'arrow', from: 'ask', to: 'days' },
        { type: 'arrow', from: 'days', to: 'check' },
        { type: 'arrow', from: 'check', to: 'go' },
      ],
    }]],
  },
  {
    ar: 'وماذا لو رُفض؟', en: 'And if it is refused?',
    calls: [['draw', { items: [{ type: 'arrow', kind: 'return', from: '$check', to: '$ask', from_side: 'bottom', to_side: 'bottom', label: { ar: 'رُفض', en: 'Refused' } }] }]],
  },
  {
    ar: 'علّم ما انتهى منها، وأضف مواعيدها', en: 'Mark what is done, and add the dates',
    calls: [
      ['edit_items', { changes: [{ id: '$ask', status: 'done' }, { id: '$days', status: 'done' }, { id: '$check', status: 'progress' }] }],
      ['draw', {
        items: [{
          type: 'timeline', x: 0, y: 330, w: 980, h: 150,
          milestones: [
            { title: { ar: 'الأحد', en: 'Sunday' }, status: 'done' },
            { title: { ar: 'الاثنين', en: 'Monday' }, status: 'done' },
            { title: { ar: 'الثلاثاء', en: 'Tuesday' }, status: 'progress' },
            { title: { ar: 'الخميس', en: 'Thursday' } },
          ],
        }],
      }],
    ],
  },
];

/** Does on the board what one sentence asks for. "$ask" stands for the item that was called ask. */
async function carryOut({ calls }, ai, board, known) {
  for (const [tool, args] of calls) {
    const text = JSON.stringify(args).replace(/"\$(\w+)"/g, (_, ref) => JSON.stringify(known[ref]));
    const { items = [] } = await ai.call(tool, { board, ...JSON.parse(text) });
    for (const { ref, id } of items) if (ref) known[ref] = id;
  }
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

      await gif(frames, 'demo');
    }),

  /** The board of somebody who watches an AI app work on it, with what they said above it. */
  ai: () =>
    withHelper({ viewport: { width: WIDE, height: 660 } }, async (page, ai, context) => {
      const { board: id } = await ai.call('create_board', { title: 'طلب إجازة' });
      await ai.call('draw', { board: id, items: [HEADING] });
      const { link } = await ai.call('show_board', { board: id, area: { x: -20, y: -20, w: 1020, h: 540 } });
      await page.goto(link);
      await pause(page, 2500);

      // The sentences are set in the font of the site, on a page of it that is emptied.
      const strip = await context.newPage();
      await strip.setViewportSize({ width: WIDE, height: 92 });
      await strip.goto(`${BASE}/ai`);
      const say = async ({ ar, en }) => {
        await strip.evaluate(([ar, en]) => {
          document.body.innerHTML = '<div style="box-sizing:border-box;height:92px;padding:0 28px;display:flex;align-items:center;gap:20px;background:#fff;border-bottom:2px solid #dee2e6"><b dir="rtl" style="padding:10px 22px;border-radius:22px 4px 22px 22px;background:#e7f5ff;color:#1864ab;font-size:27px;font-weight:600"></b><span dir="ltr" style="color:#495057;font-size:22px"></span></div>';
          document.querySelector('b').textContent = ar;
          document.querySelector('span').textContent = en;
        }, [ar, en]);
        await strip.evaluate(() => document.fonts.ready);
        return strip.screenshot();
      };

      const frames = [];
      const shoot = async (head, delay) => {
        const png = await sharp(await page.screenshot()).extend({ top: 92 }).composite([{ input: head, left: 0, top: 0 }]).png().toBuffer();
        frames.push({ png, delay });
      };
      const known = {};
      for (const sentence of LEAVE) {
        const head = await say(sentence);
        await shoot(head, 1500);
        const before = await page.screenshot();
        await carryOut(sentence, ai, id, known);
        // Changes arrive with the next question the page asks, up to eight seconds later.
        for (let left = 60; left > 0 && before.equals(await page.screenshot()); left--) await pause(page, 200);
        for (let i = 0; i < 6; i++) await shoot(head, 90);
        await pause(page, 2500);
        await shoot(head, 2200);
      }
      const head = await say({ ar: 'وبضغطة Shift+L تقرؤها بالإنجليزية', en: 'Press Shift+L and read it in English' });
      await shoot(head, 1300);
      await page.keyboard.press('Shift+L');
      for (let i = 0; i < 5; i++) await shoot(head, 60);
      await pause(page, 1000);
      await shoot(head, 2800);
      await strip.close();
      await gif(frames, 'ai');
    }),

  /** Allowing an app, its answer in a chat, and the list it can be disconnected from. */
  'ai-phone': () =>
    withHelper({ ...PHONE, email: 'salma@example.com' }, async (page, ai, context) => {
      const callback = 'https://assistant.example.com/callback';
      const app = await (await fetch(`${BASE}/api/auth/oauth2/register`, {
        method: 'POST', headers: { origin: BASE, 'content-type': 'application/json' },
        body: JSON.stringify({ client_name: 'Assistant', redirect_uris: [callback], token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'] }),
      })).json();
      await page.goto(`${BASE}/api/auth/oauth2/authorize?${new URLSearchParams({
        response_type: 'code', client_id: app.client_id, redirect_uri: callback, scope: 'boards:read boards:write', state: 'x', resource: `${BASE}/mcp`,
        code_challenge: 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM', code_challenge_method: 'S256',
      })}`);
      await page.getByRole('button', { name: 'السماح', exact: true }).waitFor();
      await pause(page);
      const ask = await page.screenshot();

      await page.goto(`${BASE}/account#apps`);
      await pause(page, 1500);
      await page.locator('#apps').evaluate((el) => scrollTo(0, el.getBoundingClientRect().top + scrollY - 90));
      await pause(page);
      const list = await page.screenshot();

      const { board: id } = await ai.call('create_board', { title: 'طلب إجازة' });
      await ai.call('draw', { board: id, items: [HEADING] });
      const known = {};
      for (const sentence of LEAVE) await carryOut(sentence, ai, id, known);
      const result = await ai.raw('show_board', { board: id, language: 'ar' });
      const html = await ai.page('ui://freedraw/board.html');
      // A chat of no app in particular. The board in it is the real view, in a sealed frame as chats have it. Such a
      // frame believes to be half as wide where Chrome imitates a sharp screen, so this window is large instead.
      const large = await context.browser().newContext({ viewport: { width: 780, height: 1688 }, locale: 'ar' });
      const chatPage = await large.newPage();
      const chat = `<!doctype html><html lang="ar" dir="rtl"><meta name="viewport" content="width=device-width"><style>
        @font-face{font-family:Plex;src:url(${BASE}/PLEX)}
        html{zoom:2}body{margin:0;padding:28px 16px;box-sizing:border-box;height:844px;display:flex;flex-direction:column;gap:20px;font:17px/1.7 Plex,sans-serif;color:#212529}
        p{margin:0}.me{align-self:flex-end;padding:10px 18px;border-radius:20px;background:#f1f3f5}iframe{width:100%;border:0;border-radius:14px}
        .box{margin-top:auto;padding:14px 18px;border:1px solid #ced4da;border-radius:26px;color:#868e96}</style>
        <p class="me">أرني لوحة طلب الإجازة</p><p>هذه لوحتك. قُدّم الطلب، وننتظر موافقة المدير.</p>
        <iframe id="view" sandbox="allow-scripts"></iframe><p>هل أضيف من ينوب عن الموظف؟</p><div class="box">اكتب رسالة</div></html>`;
      const { font } = await page.evaluate(() => {
        const rules = [...document.styleSheets].flatMap((sheet) => { try { return [...sheet.cssRules]; } catch { return []; } });
        const face = rules.find((r) => r instanceof CSSFontFaceRule && /plex/i.test(r.style.fontFamily) && /arabic/i.test(r.cssText) && /400/.test(r.style.fontWeight));
        return { font: face && new URL(/url\("?([^")]+)/.exec(face.cssText)[1], face.parentStyleSheet.href ?? location.href).pathname };
      });
      if (!font) throw new Error('The font of the site was not found');
      await chatPage.route('http://localhost:4998/', (route) => route.fulfill({ contentType: 'text/html; charset=utf-8', body: chat.replace('/PLEX', font) }));
      await chatPage.route('**/*.woff2', async (route) => {
        const response = await route.fetch();
        await route.fulfill({ response, headers: { ...response.headers(), 'access-control-allow-origin': '*' } });
      });
      await chatPage.goto('http://localhost:4998/');
      await chatPage.evaluate(([html, result]) => {
        const frame = document.querySelector('iframe');
        addEventListener('message', ({ data, source }) => {
          const say = (m) => source.postMessage({ jsonrpc: '2.0', ...m }, '*');
          if (data.method === 'ui/initialize') say({ id: data.id, result: { protocolVersion: '2026-01-26', hostInfo: { name: 'chat', version: '1' }, hostCapabilities: {}, hostContext: { displayMode: 'inline', availableDisplayModes: ['inline', 'fullscreen'], locale: 'ar' } } });
          else if (data.method === 'ui/notifications/initialized') say({ method: 'ui/notifications/tool-result', params: result });
          else if (data.method === 'ui/notifications/size-changed') frame.style.height = `${data.params.height}px`;
          else if (data.id) say({ id: data.id, result: {} });
        });
        frame.srcdoc = html;
      }, [html, result]);
      await chatPage.frameLocator('#view').locator('#draw-ar').waitFor();
      await pause(chatPage, 1500);
      const inChat = await chatPage.screenshot();
      await large.close();
      await row([ask, inChat, list], 'ai-phone', { height: 1200, gap: 50, radius: 44 });
    }),
};

const names = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(PICTURES);
await Promise.all(names.map((name) => PICTURES[name]().then(() => console.log('✓', name), (e) => { console.error('✗', name, e.message); process.exitCode = 1; })));
