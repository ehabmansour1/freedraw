import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import manifest from '@/app/manifest';
import { problemOf } from '@/app/open/to-board';

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url));

/** Width and height are at a fixed place in every PNG file. */
const sizeOf = (path: string) => {
  const png = read(path);
  return `${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`;
};

describe('manifest', () => {
  const app = manifest();
  const pictures = [...app.icons!, ...app.screenshots!, ...app.shortcuts!.flatMap((s) => s.icons!)];

  it.each(pictures.map((p) => [p.src, p.sizes]))('%s is a file of the size it claims: %s', (src, sizes) => {
    expect(sizeOf(`public${src}`)).toBe(sizes);
  });

  it('can be installed: a start address inside its scope and icons for every shape', () => {
    expect(app.start_url!.startsWith(app.scope!)).toBe(true);
    expect(app.icons!.map((icon) => icon.purpose)).toEqual(['any', 'any', 'maskable', 'monochrome']);
  });
});

describe('service worker', () => {
  const worker = read('public/sw.js').toString();

  it('uses the names that the pages use', () => {
    expect(worker).toContain("const PICTURES = 'pictures'");
    expect(read('src/pwa/storage.ts').toString()).toContain("const PICTURES = 'pictures'");
    expect(worker).toContain("const SHARED = 'shared'");
    expect(read('src/pwa/shared.ts').toString()).toContain("const CACHE = 'shared'");
    expect(worker).toContain(`'${manifest().share_target!.action}'`);
  });
});

describe('opening files', () => {
  it('tells a bad file from a full disk', () => {
    expect(problemOf(Object.assign(new Error('newer'), { problem: 'newer' }))).toBe('newer');
    expect(problemOf(new DOMException('full', 'QuotaExceededError'))).toBe('storage');
    expect(problemOf('?')).toBe('storage');
  });
});
