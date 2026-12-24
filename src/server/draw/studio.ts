import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createCanvas, type Canvas, DOMMatrix, GlobalFonts, loadImage, Path2D, type SKRSContext2D } from '@napi-rs/canvas';
import { setStudio, type Studio } from '@/engine/studio';
import { setMeasurer, tuneText } from '@/engine/text';
import { checkedSize } from './size';

/**
 * Lets the server draw and measure with the same engine and the same fonts as
 * the browser, so that a board an AI app makes has boxes that fit their text,
 * and pictures can be made while nobody has the board open.
 */

type Face = [family: string, path: string, weight?: string];

const SERVED = 'public/fonts';
const OWN = 'src/server/draw/fonts';

/**
 * A browser takes Arabic from one file of a family and Latin from another. Here
 * each file is a family of its own, and a list of fonts names them all.
 */
const FACES: Face[] = [
  ['Aref Ruqaa', `${SERVED}/aref-ruqaa-arabic-400-normal.woff2`],
  ['Patrick Hand', `${SERVED}/patrick-hand-latin-400-normal.woff2`],
  ['Tajawal', `${SERVED}/tajawal-arabic-400-normal.woff2`, '400'],
  ['Tajawal', `${SERVED}/tajawal-arabic-700-normal.woff2`, '700'],
  ['Tajawal Latin', `${SERVED}/tajawal-latin-400-normal.woff2`, '400'],
  ['Tajawal Latin', `${SERVED}/tajawal-latin-700-normal.woff2`, '700'],
  ['Playpen Sans Arabic', `${SERVED}/playpen-sans-arabic-arabic-wght-normal.woff2`, '100 800'],
  ['Playpen Sans Arabic Latin', `${SERVED}/playpen-sans-arabic-latin-wght-normal.woff2`, '100 800'],
  ['Amiri', `${SERVED}/amiri-arabic-400-normal.woff2`, '400'],
  ['Amiri', `${SERVED}/amiri-arabic-700-normal.woff2`, '700'],
  // The rest stands in for fonts that every device brings along and a server does not have.
  ['Amiri Latin', `${OWN}/amiri-latin-400.woff2`, '400'],
  ['Amiri Latin', `${OWN}/amiri-latin-700.woff2`, '700'],
  ['Mono', `${OWN}/ibm-plex-mono-latin-400.woff2`, '400'],
  ['Mono', `${OWN}/ibm-plex-mono-latin-700.woff2`, '700'],
  ['Emoji', `${OWN}/noto-emoji-400.woff2`],
  ['Signs', `${OWN}/DejaVuSans.ttf`],
];
const PAIRED = new Set(['Tajawal', 'Playpen Sans Arabic', 'Amiri']);

/** Next cannot tell which files these are and would pack the whole project. next.config.ts names them. */
const load = (path: string) => readFile(join(/* turbopackIgnore: true */ process.cwd(), path));

/** The families of the engine that exist here, then emoji and signs for whatever they lack. */
function familyHere(name: string): string[] {
  if (name === 'Consolas') return ['Mono'];
  if (!name.startsWith("'") || name === "'Times New Roman'" || name === "'Segoe UI'") return [];
  const plain = name.slice(1, -1);
  return PAIRED.has(plain) ? [plain, `${plain} Latin`] : [plain];
}

const stacks = new Map<string, string>();
/** The same CSS font with the names used here. */
function stackHere(font: string): string {
  let here = stacks.get(font);
  if (!here) {
    if (stacks.size > 2_000) stacks.clear();
    const [, look, families] = /^(.*?px) (.*)$/.exec(font) ?? ['', '400 16px', "'Tajawal'"];
    const list = [...families.split(',').flatMap((name) => familyHere(name.trim())), 'Emoji', 'Signs'];
    stacks.set(font, (here = `${look} ${list.map((name) => `'${name}'`).join(',')}`));
  }
  return here;
}

/** A canvas whose text understands the font lists of the engine. */
function canvas(): HTMLCanvasElement {
  const made = createCanvas(1, 1);
  const context = made.getContext('2d');
  const own = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(context), 'font')!;
  Object.defineProperty(context, 'font', {
    get: () => own.get!.call(context),
    set: (font: string) => own.set!.call(context, stackHere(font)),
  });
  return made as unknown as HTMLCanvasElement;
}

/** About 240 MB for all pictures of a drawing. Unpacked in full, those of one board could fill the whole memory. */
const PIXELS = 60_000_000;

/** One after the other, because unpacking a large photo takes 160 MB for a moment. */
let unpacking: Promise<unknown> = Promise.resolve();

async function unpack(bytes: Buffer, most: number): Promise<CanvasImageSource> {
  const image = await loadImage(bytes);
  const scale = Math.sqrt(most / (image.width * image.height));
  if (scale >= 1) return image as unknown as CanvasImageSource;
  const small = createCanvas(Math.max(1, Math.floor(image.width * scale)), Math.max(1, Math.floor(image.height * scale)));
  const context = small.getContext('2d');
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, 0, 0, small.width, small.height);
  return small as unknown as CanvasImageSource;
}

const server: Studio = {
  pixels: PIXELS,
  canvas,
  path: (d) => new Path2D(d) as unknown as globalThis.Path2D,
  matrix: (values) => new DOMMatrix(values) as unknown as globalThis.DOMMatrix,
  // Boards hold their pictures as data. Anything else would make this server fetch what a board tells it to.
  async picture(dataUrl, most = PIXELS) {
    const data = /^data:image\/(?:png|jpeg|webp);base64,(.+)$/.exec(dataUrl)?.[1];
    const bytes = data && Buffer.from(data, 'base64');
    if (!bytes || !checkedSize(bytes)) throw new Error('no picture');
    const image = unpacking.then(() => unpack(bytes, most));
    unpacking = image.catch(() => undefined);
    return image;
  },
  blob: (from, type, quality) => (from as unknown as Canvas).convertToBlob({ type, quality }),
  font: async (file) => new Uint8Array(await load(`${SERVED}/${file}`)),
};

let ready: Promise<void> | null = null;

/** Has to be awaited before anything is drawn or measured. */
export function openStudio(): Promise<void> {
  return (ready ??= start().catch((error) => {
    ready = null;
    throw error;
  }));
}

async function start() {
  const files = await Promise.all(FACES.map(([, path]) => load(path)));
  FACES.forEach(([family, , weight], i) => GlobalFonts.register(files[i], family, weight ? { weight } : undefined));
  setStudio(server);
  const context = canvas().getContext('2d') as unknown as SKRSContext2D & CanvasRenderingContext2D;
  tuneText(context);
  setMeasurer({
    width(s, font, dir) {
      context.font = font;
      context.direction = dir;
      return context.measureText(s).width;
    },
    metrics(font) {
      context.font = font;
      const m = context.measureText('x');
      return { ascent: m.fontBoundingBoxAscent, descent: m.fontBoundingBoxDescent };
    },
  });
}
