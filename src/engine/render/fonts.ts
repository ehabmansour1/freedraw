import type { Op } from '../types';

/** The font files a drawing needs, so an exported picture can carry them. */

type Subset = 'arabic' | 'latin';

/** Same ranges as src/app/fonts.css. */
const RANGE: Record<Subset, string> = {
  arabic:
    'U+0600-06FF,U+0750-077F,U+0870-088E,U+0890-0891,U+0897-08E1,U+08E3-08FF,U+200C-200E,U+2010-2011,U+204F,U+2E41,U+FB50-FDFF,U+FE70-FE74,U+FE76-FEFC',
  latin:
    'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD',
};

interface Face {
  family: string;
  subset: Subset;
  weight: string;
  file: string;
}

const face = (family: string, subset: Subset, weight: string, file = weight): Face => ({
  family,
  subset,
  weight,
  file: `${family.toLowerCase().replaceAll(' ', '-')}-${subset}-${file}-normal.woff2`,
});

const FACES: Face[] = [
  face('Aref Ruqaa', 'arabic', '400'),
  face('Patrick Hand', 'latin', '400'),
  face('Tajawal', 'arabic', '400'),
  face('Tajawal', 'latin', '400'),
  face('Tajawal', 'arabic', '700'),
  face('Tajawal', 'latin', '700'),
  face('Playpen Sans Arabic', 'arabic', '100 800', 'wght'),
  face('Playpen Sans Arabic', 'latin', '100 800', 'wght'),
  face('Amiri', 'arabic', '400'),
  face('Amiri', 'arabic', '700'),
];

const ARABIC = /[\u0600-\u06FF\u0750-\u077F\u0870-\u08FF\uFB50-\uFDFF\uFE70-\uFEFC]/;
const GENERIC = /^(?:monospace|serif|sans-serif|cursive)$/;
const LATIN = /[\u0021-\u024F]/;

/** For each script in a text, the first family of its stack that really covers it. */
function facesFor(op: Extract<Op, { t: 'text' }>): Face[] {
  const bold = (op.weight ?? 400) > 500;
  const stack = op.font.split(',').map((f) => f.replaceAll("'", '').trim());
  const find = (subset: Subset): Face[] => {
    for (const family of stack) {
      // A generic family always has Latin letters, so nothing after it is used for them.
      if (subset === 'latin' && GENERIC.test(family)) return [];
      const list = FACES.filter((f) => f.family === family && f.subset === subset);
      const hit = list.find((f) => f.weight === (bold ? '700' : '400')) ?? list[0];
      if (hit) return [hit];
    }
    return [];
  };
  return [...(ARABIC.test(op.s) ? find('arabic') : []), ...(LATIN.test(op.s) ? find('latin') : [])];
}

const inlined = new Map<string, Promise<string | null>>();

/** A font file as a data URL, or null when it cannot be read: the picture then falls back to a system font. */
function inline(file: string): Promise<string | null> {
  let url = inlined.get(file);
  if (!url) {
    url = fetch(`/fonts/${file}`)
      .then(async (res) => {
        if (!res.ok) throw new Error(String(res.status));
        const bytes = new Uint8Array(await res.arrayBuffer());
        let raw = '';
        // In pieces: the call stack cannot take a whole font as arguments.
        for (let i = 0; i < bytes.length; i += 0x8000) raw += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        return `data:font/woff2;base64,${btoa(raw)}`;
      })
      .catch(() => {
        inlined.delete(file);
        return null;
      });
    inlined.set(file, url);
  }
  return url;
}

/** @font-face rules for the fonts these primitives use. `link` points at this site, `embed` carries the files. */
export async function fontCss(ops: Op[], mode: 'embed' | 'link'): Promise<string> {
  const used = new Set(ops.flatMap((op) => (op.t === 'text' ? facesFor(op) : [])));
  const origin = typeof location === 'undefined' ? '' : location.origin;
  const rules = await Promise.all(
    Array.from(used, async (f) => {
      const src = mode === 'embed' ? await inline(f.file) : `${origin}/fonts/${f.file}`;
      return src
        ? `@font-face{font-family:'${f.family}';font-weight:${f.weight};src:url(${src}) format('woff2');unicode-range:${RANGE[f.subset]}}`
        : '';
    }),
  );
  return rules.join('');
}
