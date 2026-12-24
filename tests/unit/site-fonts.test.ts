import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { El, FontKey } from '@/engine/types';

/** Which fonts are fetched and kept: half a megabyte of them is used by few boards. */

const text = (font: FontKey) => ({ type: 'text', id: font, font }) as unknown as El;

describe('loadFonts', () => {
  let asked: string[] = [];
  beforeEach(() => {
    vi.resetModules();
    asked = [];
    vi.stubGlobal('document', { fonts: { load: async (face: string) => void asked.push(/'(.+)'/.exec(face)![1]) } });
  });
  afterEach(() => vi.unstubAllGlobals());

  const names = () => [...new Set(asked)].sort();
  const EVERYDAY = ['Aref Ruqaa', 'Patrick Hand', 'Tajawal'];

  it('leaves the large families alone when nothing uses them', async () => {
    const { loadFonts, rareFontsIn } = await import('@/engine/text');
    await loadFonts(rareFontsIn([text('hand'), text('sans'), { type: 'pen' } as El]));
    expect(names()).toEqual(EVERYDAY);
  });

  it('loads the family that an element is written with, and nothing twice', async () => {
    const { fontsArrived, loadFonts, rareFontsIn } = await import('@/engine/text');
    expect(rareFontsIn([text('naskh'), text('hand'), text('naskh')])).toEqual(['naskh']);
    await loadFonts(['naskh']);
    expect(names()).toEqual(['Amiri', ...EVERYDAY]);
    expect([fontsArrived(['naskh']), fontsArrived(['pen']), fontsArrived()]).toEqual([true, false, false]);
    const before = asked.length;
    await loadFonts(['naskh']);
    expect(asked).toHaveLength(before);
  });

  it('loads everything when it is not told what for, as an export needs it', async () => {
    const { fontsArrived, loadFonts } = await import('@/engine/text');
    await loadFonts();
    expect(names()).toEqual(['Amiri', 'Aref Ruqaa', 'Patrick Hand', 'Playpen Sans Arabic', 'Tajawal']);
    expect(fontsArrived()).toBe(true);
  });

  it('drops what was measured with a stand-in when a family arrives later', async () => {
    const { fontsVersion, loadFonts } = await import('@/engine/text');
    await loadFonts([]);
    const first = fontsVersion();
    await loadFonts(['pen']);
    expect(fontsVersion()).toBeGreaterThan(first);
  });
});

describe('templates', () => {
  it('name the large fonts they are written with, or their boxes would be measured with a stand-in', async () => {
    vi.resetModules();
    const wanted: (readonly FontKey[])[] = [];
    vi.doMock('@/engine/text', async (original) => ({
      ...(await original<typeof import('@/engine/text')>()),
      loadFonts: async (families: readonly FontKey[]) => void wanted.push(families),
    }));
    const { TEMPLATES } = await import('@/templates');
    const { rareFontsIn } = await import('@/engine/text');
    for (const template of TEMPLATES) {
      wanted.length = 0;
      const { elements } = await template.build();
      expect([template.id, wanted[0]]).toEqual([template.id, rareFontsIn(elements)]);
    }
    vi.doUnmock('@/engine/text');
  });
});

it('keeps the font of the interface out of the drawings', async () => {
  const { fontStack } = await import('@/engine/text');
  for (const font of ['hand', 'pen', 'sans', 'naskh', 'mono'] as const)
    for (const lang of ['ar', 'en'] as const)
      for (const role of ['head', 'body'] as const) expect(fontStack(font, lang, role)).not.toMatch(/thmanyah|inherit|var\(/i);
});

it('keeps the files of Thmanyah out of the repository, which is public', () => {
  const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8' }).split('\n');
  expect(files).toContain('src/app/ui-font/thmanyah.ts');
  expect(files.filter((path) => /thmanyah.*\.(?:woff2?|[ot]tf)$/i.test(path))).toEqual([]);
});

describe('service worker', () => {
  const FONTS = readdirSync('public/fonts').filter((name) => name.endsWith('.woff2'));
  const LARGE = FONTS.filter((name) => /^(?:playpen|amiri)/.test(name)).map((name) => `/fonts/${name}`);
  const SMALL = FONTS.map((name) => `/fonts/${name}`).filter((path) => !LARGE.includes(path));

  /** public/sw.js with caches in memory, on a site whose style sheet names every font. */
  function deploy(build: string, stores = new Map<string, Map<string, Response>>()) {
    const requests: string[] = [];
    const on: Record<string, (event: unknown) => void> = {};
    const pathOf = (key: string | Request) => (typeof key === 'string' ? key : new URL(key.url).pathname);
    const open = (name: string) => {
      const store = stores.get(name) ?? new Map<string, Response>();
      stores.set(name, store);
      return {
        match: async (key: string | Request) => store.get(pathOf(key))?.clone(),
        put: async (key: string | Request, response: Response) => void store.set(pathOf(key), response),
      };
    };
    const fetched = (path: string) => {
      requests.push(path);
      const body = path.endsWith('.css') ? FONTS.map((name) => `url(/fonts/${name})`).join() : path.includes('.') ? 'bytes' : '/_next/static/immutable/chunks/style.css';
      const response = new Response(body);
      Object.defineProperty(response, 'type', { value: 'basic' });
      return response;
    };
    const self = { BUILD: build, location: { origin: 'https://example.com' }, addEventListener: (type: string, fn: (event: unknown) => void) => (on[type] = fn), skipWaiting: () => {} };
    const caches = {
      open: async (name: string) => open(name),
      keys: async () => [...stores.keys()],
      match: async (key: string) => [...stores.values()].map((store) => store.get(key)).find(Boolean)?.clone(),
    };
    runInNewContext(readFileSync('public/sw.js', 'utf8'), { self, caches, importScripts: () => {}, fetch: async (path: string) => fetched(path), Response, URL, console, setTimeout, clearTimeout });
    const send = async (type: string, data?: unknown) => {
      let done: Promise<unknown> = Promise.resolve();
      on[type]({ data, waitUntil: (work: Promise<unknown>) => (done = work) });
      await done;
    };
    return { stores, requests, send, has: (path: string) => stores.get(`app-${build}`)!.has(path) };
  }

  it('leaves the large fonts out of the first download, and only those', async () => {
    const site = deploy('one');
    await site.send('install');
    expect(LARGE).toHaveLength(4);
    expect(site.requests.filter((path) => LARGE.includes(path))).toEqual([]);
    expect(SMALL.filter((path) => !site.has(path))).toEqual([]);
  });

  it('keeps them when a page used them, and all of them when the page says that the line is free', async () => {
    const site = deploy('one');
    await site.send('install');
    await site.send('message', { type: 'keep', files: [LARGE[0], '/boards'] });
    expect(LARGE.filter(site.has)).toEqual([LARGE[0]]);
    await site.send('message', { type: 'rare' });
    expect(LARGE.filter(site.has)).toEqual(LARGE);
  });

  it('takes them along to the next version without asking for them again', async () => {
    const first = deploy('one');
    await first.send('install');
    await first.send('message', { type: 'keep', files: [LARGE[2]] });
    const next = deploy('two', first.stores);
    await next.send('install');
    expect(LARGE.filter(next.has)).toEqual([LARGE[2]]);
    expect(next.requests.filter((path) => path.startsWith('/fonts/'))).toEqual([]);
  });
});
