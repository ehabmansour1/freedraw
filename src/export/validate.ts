import { generateKeyBetween, generateNKeysBetween } from 'fractional-indexing';
import { DEFAULT_STYLE, INK } from '@/engine/theme';
import { ImportError } from './problem';
import type {
  Badge, Base, Bi, Binding, DocSettings, El, FileData, LineEl, Milestone, Scene, StatusKey, TableEl,
} from '@/engine/types';

/**
 * Boards that come from outside: files, the clipboard, pictures with a board
 * inside. Nothing is trusted. What can be repaired is repaired, the rest is
 * left out, and unknown keys never get through. The result satisfies the
 * stricter rules of the server (src/server/validate.ts).
 */

const MAX_TEXT = 20_000;
const MAX_TITLE = 200;
const MAX_POINTS = 2_000;
const FAR = 1e7;
/** Cells of all tables together. A line of text can ask for a table with 50,000 empty ones, and a file for thousands of such tables. */
const MAX_CELLS = 500_000;

type Raw = Record<string, unknown>;
const isRaw = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

const num = (v: unknown, min: number, max: number, fallback: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
const coord = (v: unknown) => num(v, -FAR, FAR, 0);
const size = (v: unknown) => num(v, 0, FAR, 0);
const int = (v: unknown, fallback: number) => (Number.isSafeInteger(v) ? (v as number) : fallback);
const flag = (v: unknown) => v === true;
const text = (v: unknown, max = MAX_TEXT) => (typeof v === 'string' ? v.slice(0, max) : '');
const bi = (v: unknown, max = MAX_TEXT): Bi => (isRaw(v) ? { ar: text(v.ar, max), en: text(v.en, max) } : { ar: '', en: '' });

/** One of a fixed set of words, otherwise the first of them. */
const oneOf = <T extends string>(...words: [T, ...T[]]) => (v: unknown, fallback: T = words[0]): T =>
  (words as string[]).includes(v as string) ? (v as T) : fallback;

const statusOf = oneOf<StatusKey>('plain', 'done', 'ready', 'progress', 'blocked', 'rule');
const statusOrNone = (v: unknown): StatusKey | null => (typeof v === 'string' && statusOf(v) === v ? v : null);
const fillStyle = oneOf('none', 'hachure', 'cross', 'dots', 'solid');
const strokeStyle = oneOf('solid', 'dashed', 'dotted');
const font = oneOf('hand', 'pen', 'sans', 'naskh', 'mono');
const align = oneOf('center', 'start', 'end');
const head = oneOf('none', 'arrow', 'triangle', 'dot', 'diamond');
const paper = oneOf('dots', 'grid', 'lines', 'script', 'plain');
const lineKind = oneOf('plain', 'flow', 'return', 'resubmit', 'sync');
const routing = oneOf('curve', 'straight', 'elbow');
const penMode = oneOf('pen', 'marker', 'reed');
const shapeKind = oneOf(
  'rect', 'round', 'ellipse', 'diamond', 'triangle', 'parallelogram', 'hexagon', 'cylinder', 'document', 'cloud', 'star', 'heart', 'speech',
);

const ID = /^[A-Za-z0-9_-]{1,40}$/;
const FILE_ID = /^[A-Za-z0-9_-]{1,64}$/;
/** Names that every object has, such as "constructor". Looked up as an id they would find something that is no element. */
const isTaken = (s: string) => s in {};
const isId = (v: unknown): v is string => typeof v === 'string' && ID.test(v) && !isTaken(v);
const isFileId = (v: unknown): v is string => typeof v === 'string' && FILE_ID.test(v) && !isTaken(v);
const newId = () => crypto.randomUUID().replaceAll('-', '').slice(0, 16);
const newSeed = () => (Math.random() * 2 ** 31) | 0;

/** #rgb and #rrggbb, always written the long way. */
export function parseColor(v: unknown, fallback: string): string {
  if (typeof v !== 'string') return fallback;
  if (/^#[0-9a-f]{6}$/i.test(v)) return v.toLowerCase();
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(v);
  return short ? `#${short.slice(1).map((c) => c + c).join('')}`.toLowerCase() : fallback;
}

const LINK_PROTOCOLS = new Set(['http:', 'https:', 'mailto:']);

/** The link if it is safe to follow, otherwise null. */
export function parseLink(v: unknown): string | null {
  if (typeof v !== 'string' || v.length > 2_048 || !URL.canParse(v)) return null;
  return LINK_PROTOCOLS.has(new URL(v).protocol) ? v : null;
}

/** Numbers in groups of `per`, cut to whole groups; null when fewer than `min` groups are left. */
function points(v: unknown, per: 2 | 3, min: number): number[] | null {
  const raw = list(v).slice(0, MAX_POINTS * per);
  const whole = raw.slice(0, raw.length - (raw.length % per));
  return whole.length >= min * per ? whole.map((n, i) => (per === 3 && i % 3 === 2 ? num(n, 0, 1, 0.5) : coord(n))) : null;
}

function binding(v: unknown): Binding | null {
  if (!isRaw(v) || !isId(v.id)) return null;
  return { id: v.id, fx: num(v.fx, -100, 100, 0.5), fy: num(v.fy, -100, 100, 0.5) };
}

function badge(v: unknown): Badge | null {
  return isRaw(v) ? { status: statusOf(v.status), text: bi(v.text), pos: v.pos === 'bs' ? 'bs' : 'te' } : null;
}

function base(raw: Raw, id: string): Base {
  const angle = num(raw.angle, -1_000, 1_000, 0);
  return {
    id,
    x: coord(raw.x),
    y: coord(raw.y),
    w: size(raw.w),
    h: size(raw.h),
    angle,
    stroke: parseColor(raw.stroke, INK),
    fill: parseColor(raw.fill, DEFAULT_STYLE.fill),
    fillStyle: fillStyle(raw.fillStyle),
    strokeWidth: num(raw.strokeWidth, 0, 500, DEFAULT_STYLE.strokeWidth),
    strokeStyle: strokeStyle(raw.strokeStyle),
    roughness: num(raw.roughness, 0, 10, 1),
    opacity: num(raw.opacity, 0, 100, 100),
    seed: int(raw.seed, newSeed()),
    groups: [...new Set(list(raw.groups).filter(isId))].slice(0, 50),
    frame: isId(raw.frame) ? raw.frame : null,
    locked: flag(raw.locked),
    link: parseLink(raw.link),
    z: text(raw.z, 500),
    // A fresh start: these belong to the board the elements came from.
    version: 1,
    nonce: int(raw.nonce, 0),
    updated: Math.max(0, int(raw.updated, 0)),
    deleted: false,
  };
}

const fontSize = (v: unknown, fallback = 22) => num(v, 1, 2_000, fallback);

const MAX_COLUMNS = 100;
const MAX_ROWS = 500;
const cellsIn = (raw: Raw) => (raw.type === 'table' ? Math.min(MAX_COLUMNS, list(raw.cols).length) * Math.min(MAX_ROWS, list(raw.rows).length) : 0);

function table(b: Base, raw: Raw): TableEl | null {
  const cols = list(raw.cols).slice(0, MAX_COLUMNS).map(size);
  const rows = list(raw.rows).slice(0, MAX_ROWS).map(size);
  if (!cols.length || !rows.length) return null;
  const cells = rows.map((_, r) => cols.map((__, c) => bi(list(list(raw.cells)[r])[c])));
  return { ...b, type: 'table', cells, cols, rows, header: flag(raw.header), font: font(raw.font), fontSize: fontSize(raw.fontSize, 16) };
}

function milestones(v: unknown): Milestone[] {
  const seen = new Set<string>();
  return list(v).filter(isRaw).slice(0, 200).map((m) => {
    const id = isId(m.id) && !seen.has(m.id) ? m.id : newId();
    seen.add(id);
    return { id, title: bi(m.title), body: bi(m.body), status: statusOf(m.status) };
  });
}

function line(b: Base, raw: Raw): LineEl | null {
  const pts = points(raw.pts, 2, 2);
  return pts && {
    ...b, type: 'line', angle: 0, pts, kind: lineKind(raw.kind), routing: routing(raw.routing), bend: coord(raw.bend),
    startHead: head(raw.startHead), endHead: head(raw.endHead), start: binding(raw.start), end: binding(raw.end),
    label: bi(raw.label), labelAt: num(raw.labelAt, 0, 1, 0.5), fontSize: fontSize(raw.fontSize, 16),
  };
}

/** One element, or null when its kind is unknown or it cannot be drawn. */
function element(raw: Raw, id: string): El | null {
  const b = base(raw, id);
  switch (raw.type) {
    case 'shape':
      return {
        ...b, type: 'shape', kind: shapeKind(raw.kind), title: bi(raw.title), body: bi(raw.body), font: font(raw.font),
        fontSize: fontSize(raw.fontSize), align: align(raw.align), status: statusOrNone(raw.status), badge: badge(raw.badge),
      };
    case 'note':
      return {
        ...b, type: 'note', title: bi(raw.title), body: bi(raw.body), tag: text(raw.tag), font: font(raw.font),
        fontSize: fontSize(raw.fontSize), align: align(raw.align), status: statusOrNone(raw.status),
      };
    case 'text':
      return {
        ...b, type: 'text', text: bi(raw.text), font: font(raw.font), fontSize: fontSize(raw.fontSize), align: align(raw.align, 'start'),
        autoWidth: flag(raw.autoWidth), underline: flag(raw.underline),
      };
    case 'pen': {
      const pts = points(raw.pts, 3, 1);
      return pts && { ...b, type: 'pen', mode: penMode(raw.mode), pts };
    }
    case 'line':
      return line(b, raw);
    case 'frame':
      return { ...b, type: 'frame', title: bi(raw.title) };
    case 'image':
      return isFileId(raw.fileId) ? { ...b, type: 'image', fileId: raw.fileId, alt: bi(raw.alt) } : null;
    case 'legend':
      return { ...b, type: 'legend' };
    case 'timeline':
      return { ...b, type: 'timeline', title: bi(raw.title), items: milestones(raw.items) };
    case 'table':
      return table(b, raw);
    default:
      return null;
  }
}

const PICTURE = /^data:(image\/(?:png|jpeg|webp));base64,[A-Za-z0-9+/]+={0,2}$/;

function files(v: unknown, used: Set<string>): Record<string, FileData> {
  if (!isRaw(v)) return {};
  const out: Record<string, FileData> = {};
  for (const id of used) {
    const f = Object.hasOwn(v, id) ? v[id] : null;
    if (!isRaw(f) || typeof f.dataUrl !== 'string') continue;
    const mime = PICTURE.exec(f.dataUrl)?.[1];
    if (mime) out[id] = { id, mime: mime as FileData['mime'], dataUrl: f.dataUrl, w: num(f.w, 1, FAR, 1), h: num(f.h, 1, FAR, 1) };
  }
  return out;
}

function settings(v: unknown): DocSettings {
  const raw = isRaw(v) ? v : {};
  const names = isRaw(raw.statusNames) ? raw.statusNames : {};
  return {
    baseLang: raw.baseLang === 'en' ? 'en' : 'ar',
    paper: paper(raw.paper),
    statusNames: Object.fromEntries(
      Object.entries(names).flatMap(([k, name]) => (statusOrNone(k) && isRaw(name) ? [[k, bi(name, 200)]] : [])),
    ),
  };
}

/** Keeps the order the board had. Keys the ordering library would refuse are all made anew. */
function reorder(els: El[]): El[] {
  // Equal keys are drawn in the order of the ids, on the canvas as well.
  const sorted = [...els].sort((a, b) => (a.z < b.z ? -1 : a.z > b.z ? 1 : a.id < b.id ? -1 : 1));
  const usable = sorted.every(({ z }) => {
    try {
      generateKeyBetween(z, null);
      return /^[A-Za-z0-9]{1,500}$/.test(z);
    } catch {
      return false;
    }
  });
  if (usable) return sorted;
  // Without valid keys the order of the list itself is the best there is.
  const keys = generateNKeysBetween(null, null, els.length);
  return els.map((el, i) => ({ ...el, z: keys[i] }));
}

/**
 * Checks a list of elements and everything they refer to. However many there
 * are: a device holds more than an account does, and what comes last is the newest.
 */
export function parseElements(v: unknown): El[] {
  const taken = new Set<string>();
  const out: El[] = [];
  let cells = 0;
  for (const raw of list(v)) {
    if (!isRaw(raw) || raw.deleted === true) continue;
    if ((cells += cellsIn(raw)) > MAX_CELLS) throw new ImportError('too_large');
    const id = isId(raw.id) && !taken.has(raw.id) ? raw.id : newId();
    const el = element(raw, id);
    if (!el) continue;
    taken.add(id);
    out.push(el);
  }
  const frames = new Set(out.flatMap((e) => (e.type === 'frame' ? [e.id] : [])));
  const lines = new Set(out.flatMap((e) => (e.type === 'line' ? [e.id] : [])));
  /** A line may only hold on to something that is there and is not a line itself. */
  const held = (b: Binding | null) => (b && taken.has(b.id) && !lines.has(b.id) ? b : null);
  return reorder(out.map((el) => {
    const c = { ...el, frame: el.frame && el.frame !== el.id && frames.has(el.frame) ? el.frame : null };
    return c.type === 'line' ? { ...c, start: held(c.start), end: held(c.end) } : c;
  }));
}

/** A whole board, or null when the value is not one. */
export function parseScene(v: unknown): Scene | null {
  if (!isRaw(v) || v.format !== 'freedraw' || !Array.isArray(v.elements)) return null;
  const elements = parseElements(v.elements);
  const used = new Set(elements.flatMap((e) => (e.type === 'image' ? [e.fileId] : [])));
  return { format: 'freedraw', v: 1, title: text(v.title, MAX_TITLE), settings: settings(v.settings), elements, files: files(v.files, used) };
}
