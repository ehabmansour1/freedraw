import type { El, FontKey, Lang } from './types';

/** Fonts, direction, wrapping and measuring of mixed Arabic and Latin text. */

export type Dir = 'rtl' | 'ltr';
/** Headings of the `hand` font are calligraphic; its detail lines use a plainer face. */
export type TextRole = 'head' | 'body';

/* ------------------------------------------------------------------- fonts */

const HAND_HEAD: Record<Lang, string> = {
  ar: "'Aref Ruqaa','Patrick Hand','Tajawal',Tahoma,cursive",
  en: "'Patrick Hand','Aref Ruqaa','Tajawal',Tahoma,cursive",
};
const HAND_BODY: Record<Lang, string> = {
  ar: "'Tajawal',Tahoma,'Segoe UI',sans-serif",
  en: "'Patrick Hand','Tajawal',Tahoma,cursive",
};
const STACK: Record<Exclude<FontKey, 'hand'>, string> = {
  pen: "'Playpen Sans Arabic','Tajawal',Tahoma,cursive",
  sans: "'Tajawal',Tahoma,'Segoe UI',sans-serif",
  naskh: "'Amiri',Georgia,'Times New Roman',serif",
  // Tajawal comes last: it brings the Arabic letters but must not replace fixed-width Latin.
  mono: "Consolas,Menlo,monospace,'Tajawal'",
};

/** CSS font-family list. */
export function fontStack(font: FontKey, lang: Lang, role: TextRole = 'head'): string {
  if (font === 'hand') return (role === 'head' ? HAND_HEAD : HAND_BODY)[lang];
  return STACK[font];
}

/** Bold exists only where the family really has it: a faked bold ruins the hand fonts. */
export const headWeight = (font: FontKey) => (font === 'hand' || font === 'mono' ? 400 : 700);

const LINE_HEIGHT: Record<FontKey, Record<TextRole, number>> = {
  hand: { head: 1.22, body: 1.4 },
  pen: { head: 1.45, body: 1.5 },
  sans: { head: 1.35, body: 1.4 },
  naskh: { head: 1.5, body: 1.6 },
  mono: { head: 1.4, body: 1.4 },
};
const MARKS = /[\u064B-\u0652\u0670]/;

/* --------------------------------------------------------------- direction */

const ARABIC = '\\u0590-\\u05FF\\u0620-\\u064A\\u066E-\\u06D3\\u06D5\\u06E5\\u06E6\\u06EE\\u06EF\\u06FA-\\u08FF\\uFB1D-\\uFDFD\\uFE70-\\uFEFC';
const RTL = new RegExp(`[${ARABIC}]`);
const LETTER = /\p{L}/u;
const ALL_RTL = new RegExp(RTL, 'g');

/**
 * An Arabic field reads right to left and an English one left to right, unless
 * the text has no letter of that script; then its own script decides.
 */
export function textDir(s: string, lang: Lang): Dir {
  const rtl = RTL.test(s);
  if (lang === 'ar') return rtl || !LETTER.test(s) ? 'rtl' : 'ltr';
  if (!rtl) return 'ltr';
  return LETTER.test(s.replace(ALL_RTL, '')) ? 'ltr' : 'rtl';
}

const LRI = '\u2066';
const RLI = '\u2067';
const PDI = '\u2069';

// One Latin word or number with the signs that belong to it: C++, 50%, #12, v1.2, a@b.co, 2026-12-23.
const LATIN = 'A-Za-z0-9\\u00C0-\\u024F';
/** Brackets join a word only as a pair: f(x), but not the end of "(18.0 beta)". */
const PAIR = `\\([^\\s()${ARABIC}]*\\)`;
const LATIN_WORD = `[+\\-−#@$€£~./\\\\=<>&_]{0,4}[${LATIN}](?:(?:${PAIR}|[^\\s()،؛؟«»${ARABIC}])*(?:[${LATIN}%+#*°_/]|${PAIR}))?`;
// Words that belong together stay one run: "18.0 beta", "Next.js + React". Bare numbers do
// not join, so a list of numbers still reads from the right, but a phone number does.
const LATIN_RUN = new RegExp(`(?:\\+\\d[\\d ()-]*\\d|${LATIN_WORD}(?:(?: | [-–&+=/|·:] )(?:${LATIN_WORD}))*)`, 'g');
const HAS_LATIN = /[A-Za-z\u00C0-\u024F]/;
const ARABIC_RUN = new RegExp(`[${ARABIC}](?:[^A-Za-z0-9\\n]*[${ARABIC}\\u064B-\\u065F\\u0660-\\u0669؟؛])?`, 'g');

/**
 * Wraps runs of the other direction in Unicode isolates, so punctuation, signs
 * and numbers next to them stay where a reader expects them.
 */
export function isolate(line: string, dir: Dir): string {
  if (dir === 'ltr') return RTL.test(line) ? line.replace(ARABIC_RUN, (m) => RLI + m + PDI) : line;
  return line.replace(LATIN_RUN, (m) => {
    if (HAS_LATIN.test(m) || !m.includes(' ') || m.startsWith('+')) return LRI + m + PDI;
    return m.split(' ').map((w) => (/\d/.test(w) ? LRI + w + PDI : w)).join(' ');
  });
}

/* --------------------------------------------------------------- measuring */

export interface TextMeasurer {
  /** Advance width of one line, in the units of the font size. */
  width(s: string, font: string, dir: Dir): number;
  /** How far the font reaches above and below the baseline. */
  metrics(font: string): { ascent: number; descent: number };
}

/** Good enough for a server without a canvas: average widths by kind of letter. */
const estimate: TextMeasurer = {
  width(s, font) {
    const size = parseFloat(/([\d.]+)px/.exec(font)?.[1] ?? '16');
    if (/^\S+ \S+ Consolas/.test(font)) return s.replace(/[\u064B-\u065F\u2066-\u2069]/g, '').length * size * 0.55;
    let em = 0;
    for (const c of s) {
      if (/[\u064B-\u065F\u0670\u200B-\u200F\u2066-\u2069]/.test(c)) continue;
      if (/\s/.test(c)) em += 0.25;
      else if (/[A-Z@%&MW]/.test(c)) em += 0.6;
      else if (/[.,:;'!|ilj،؛]/.test(c)) em += 0.24;
      else em += 0.46;
    }
    return em * size;
  },
  metrics(font) {
    const size = parseFloat(/([\d.]+)px/.exec(font)?.[1] ?? '16');
    return { ascent: size * 0.98, descent: size * 0.36 };
  },
};

function canvasMeasurer(): TextMeasurer | null {
  if (typeof document === 'undefined') return null;
  const ctx = document.createElement('canvas').getContext('2d');
  if (!ctx) return null;
  tuneText(ctx);
  return {
    width(s, font, dir) {
      ctx.font = font;
      ctx.direction = dir;
      return ctx.measureText(s).width;
    },
    metrics(font) {
      ctx.font = font;
      const m = ctx.measureText('x');
      return { ascent: m.fontBoundingBoxAscent, descent: m.fontBoundingBoxDescent };
    },
  };
}

/** Glyph widths that scale exactly with the zoom. Used for measuring and for painting alike. */
export function tuneText(ctx: CanvasRenderingContext2D & { lang?: string }) {
  ctx.textRendering = 'geometricPrecision';
  // A canvas on the page takes the language of the page, which picks another typewriter font than the one measured.
  ctx.lang = '';
}

let measurer: TextMeasurer | null = null;
let widths = new Map<string, Map<string, number>>();
let widthCount = 0;
let metricsCache = new Map<string, { ascent: number; descent: number }>();
let version = 0;

function invalidate() {
  widths = new Map();
  widthCount = 0;
  metricsCache = new Map();
  version++;
}

/** Replaces how text is measured, for tests. null goes back to the default. */
export function setMeasurer(m: TextMeasurer | null) {
  measurer = m;
  invalidate();
}

/** Goes up whenever earlier measurements stop being valid. */
export const fontsVersion = () => version;

const current = () => (measurer ??= canvasMeasurer() ?? estimate);

const cssFont = (stack: string, size: number, weight = 400) => `${weight} ${size}px ${stack}`;

/** Width of a single line, remembered. */
function textWidth(s: string, font: string, dir: Dir): number {
  let m = widths.get(font);
  if (!m) widths.set(font, (m = new Map()));
  const key = dir === 'rtl' ? s : `\n${s}`;
  let w = m.get(key);
  if (w === undefined) {
    if (++widthCount > 40_000) {
      widths = new Map([[font, (m = new Map())]]);
      widthCount = 1;
    }
    w = current().width(isolate(s, dir), font, dir);
    m.set(key, w);
  }
  return w;
}

function fontMetrics(font: string) {
  let m = metricsCache.get(font);
  if (!m) metricsCache.set(font, (m = current().metrics(font)));
  return m;
}

/* ---------------------------------------------------------------- wrapping */

export interface TextOptions {
  font: FontKey;
  size: number;
  lang: Lang;
  /** Wraps at this width; without it only written line breaks count. */
  maxWidth?: number;
  weight?: number;
  role?: TextRole;
}

export interface TextLayout {
  /** Lines as written. Pass each one through isolate() when drawing it. */
  lines: { s: string; w: number }[];
  w: number;
  h: number;
  lineH: number;
  dir: Dir;
  /** From the top of a line to its baseline, the same place a browser puts it. */
  ascent: number;
}

const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
const graphemes = (s: string) => Array.from(segmenter.segment(s), (g) => g.segment);
// No-break spaces are not places to break, and neither are the spaces inside a phone number.
const TOKENS = /[^\S\u00A0\u202F]+|\+\d[\d ()-]*\d\S*|[\S\u00A0\u202F]+/g;

export function layoutText(s: string, o: TextOptions): TextLayout {
  const role = o.role ?? 'head';
  const font = cssFont(fontStack(o.font, o.lang, role), o.size, o.weight ?? 400);
  const dir = textDir(s, o.lang);
  const measure = (t: string) => textWidth(t, font, dir);
  const lines = s.replace(/\r\n?/g, '\n').split('\n').flatMap((p) => (o.maxWidth ? wrap(p, o.maxWidth, measure) : [p.trimEnd()]));

  const tall = MARKS.test(s) && (o.font === 'hand' || o.font === 'naskh') ? 0.12 : 0;
  const lineH = o.size * (LINE_HEIGHT[o.font][role] + tall);
  const m = fontMetrics(font);
  const measured = lines.map((line) => ({ s: line, w: line ? measure(line) : 0 }));
  return {
    lines: measured,
    w: measured.reduce((max, l) => Math.max(max, l.w), 0),
    h: lines.length * lineH,
    lineH,
    dir,
    ascent: (lineH + m.ascent - m.descent) / 2,
  };
}

function wrap(paragraph: string, max: number, measure: (s: string) => number): string[] {
  const out: string[] = [];
  let line = '';
  let used = 0;
  let space = '';
  const push = () => {
    out.push(line);
    line = space = '';
    used = 0;
  };
  for (const token of paragraph.match(TOKENS) ?? []) {
    if (/^[^\S\u00A0\u202F]/.test(token)) {
      space = token;
      continue;
    }
    const gap = space ? measure(space) : 0;
    let word = token;
    let w = measure(word);
    if (line && used + gap + w > max) push();
    if (w > max) {
      const pieces = cut(word, max, measure);
      word = pieces.pop()!;
      out.push(...pieces);
      w = measure(word);
    }
    // Spaces typed at the start of a paragraph stay, those at a line break do not.
    const lead = line || !out.length ? space : '';
    used += (lead ? gap : 0) + w;
    line += lead + word;
    space = '';
  }
  if (line || !out.length) out.push(line);
  return out;
}

/**
 * A word that is too wide, in pieces as long as the line allows and never
 * between a letter and its marks. The end of each line is looked for near the
 * length of the one before: measuring all that is left for every line would
 * take minutes for a word of thousands of letters.
 */
function cut(word: string, max: number, measure: (s: string) => number): string[] {
  const letters = graphemes(word);
  const out: string[] = [];
  let guess = 8;
  for (let from = 0; from < letters.length; ) {
    const piece = (length: number) => letters.slice(from, from + length).join('');
    const left = letters.length - from;
    let fits = 1;
    let over = left + 1;
    for (let length = Math.min(guess, left); length > fits; length = Math.min(length * 2, left)) {
      if (measure(piece(length)) > max) over = length;
      if (over === length) break;
      fits = length;
    }
    while (over - fits > 1) {
      const middle = (fits + over) >> 1;
      if (measure(piece(middle)) <= max) fits = middle;
      else over = middle;
    }
    out.push(piece(fits));
    from += fits;
    guess = Math.max(2, fits);
  }
  return out;
}

/* ----------------------------------------------------------------- loading */

const SAMPLE = 'أبجد هوّز Abc 123';
const FACES = {
  /** What nearly every drawing is written with. */
  everyday: ["400 24px 'Aref Ruqaa'", "400 24px 'Patrick Hand'", "400 24px 'Tajawal'", "700 24px 'Tajawal'"],
  // Half a megabyte together, and few drawings use them.
  pen: ["400 24px 'Playpen Sans Arabic'", "700 24px 'Playpen Sans Arabic'"],
  naskh: ["400 24px 'Amiri'", "700 24px 'Amiri'"],
};
type FaceSet = keyof typeof FACES;
const RARE: readonly FontKey[] = ['pen', 'naskh'] satisfies FaceSet[];

/** Which fonts these elements use besides the everyday ones, for loadFonts(). */
export function rareFontsIn(els: Iterable<El>): FontKey[] {
  const used = new Set<FontKey>();
  for (const el of els) if ('font' in el) used.add(el.font);
  return RARE.filter((font) => used.has(font));
}

const canLoad = () => typeof document !== 'undefined' && !!document.fonts;
const setsFor = (families: readonly FontKey[]) => ['everyday', ...RARE.filter((font) => families.includes(font))] as FaceSet[];
const loading = new Map<FaceSet, Promise<void>>();
const arrived = new Set<FaceSet>();

function loadSet(set: FaceSet): Promise<void> {
  let promise = loading.get(set);
  if (!promise) {
    // A family that cannot load (offline, first visit) keeps its fallback.
    promise = Promise.allSettled(FACES[set].map((f) => document.fonts.load(f, SAMPLE))).then(() => {
      arrived.add(set);
      invalidate();
    });
    loading.set(set, promise);
  }
  return promise;
}

/**
 * Loads the everyday drawing fonts and `families` in addition, by default all
 * there are. Each is loaded once, and then measurements made with stand-ins are
 * dropped.
 */
export async function loadFonts(families: readonly FontKey[] = RARE): Promise<void> {
  if (canLoad()) await Promise.all(setsFor(families).map(loadSet));
}

/** Whether loadFonts() with the same families has nothing left to wait for. */
export const fontsArrived = (families: readonly FontKey[] = RARE): boolean => !canLoad() || setsFor(families).every((set) => arrived.has(set));

/* ------------------------------------------------------------------ search */

const FOLD: Record<string, string> = { أ: 'ا', إ: 'ا', آ: 'ا', ٱ: 'ا', ى: 'ي', ی: 'ي', ئ: 'ي', ة: 'ه', ؤ: 'و', ک: 'ك' };

/** Folds spelling differences that readers ignore when they search. */
export function normalizeSearch(s: string): string {
  return s
    .normalize('NFKC')
    .replace(/[\u0610-\u061A\u0640\u064B-\u065F\u0670\u06D6-\u06DC\u06DF-\u06E4\u06E7-\u06ED\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g, '')
    .replace(/[أإآٱىیئةؤک]/g, (c) => FOLD[c])
    .replace(/[\u0660-\u0669\u06F0-\u06F9]/g, (c) => String(c.charCodeAt(0) & 15))
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}
