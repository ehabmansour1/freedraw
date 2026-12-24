import { z } from 'zod';
import type { Bi, DocSettings, El, Style } from '@/engine/types';
import type { CreateRequest, PatchRequest, Presence, ShareRequest } from '@/sync/types';
import { MAX_ELEMENTS, MAX_POINTS, MAX_TEXT, MAX_TITLE } from './limits';

/**
 * Boards come from other people, so every value that reaches the database is
 * checked here. Unknown keys are dropped. The `satisfies` clauses keep the
 * schemas in step with engine/types.ts.
 */

const FAR = 1e7;
const num = (min: number, max: number) => z.number().min(min).max(max);
const coord = num(-FAR, FAR);
const size = num(-FAR, FAR);
const count = z.int().min(0);
const flag = z.boolean();

/** Ids are keys of plain objects in the browser, where "constructor" would find something that is no element. */
const notBuiltIn = (s: string) => !(s in {});
const id = z.string().regex(/^[A-Za-z0-9_-]{1,40}$/).refine(notBuiltIn);
/** Content hashes may be a full SHA-256 in hex. */
export const fileId = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/).refine(notBuiltIn);
const colour = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const text = z.string().max(MAX_TEXT);
const bi = z.object({ ar: text, en: text }) satisfies z.ZodType<Bi>;

const LINK_PROTOCOLS = new Set(['http:', 'https:', 'mailto:']);
const link = z
  .string()
  .max(2_048)
  .refine((s) => URL.canParse(s) && LINK_PROTOCOLS.has(new URL(s).protocol));

const status = z.enum(['done', 'ready', 'progress', 'blocked', 'rule', 'plain']);
const font = z.enum(['hand', 'pen', 'sans', 'naskh', 'mono']);
const align = z.enum(['start', 'center', 'end']);
const head = z.enum(['none', 'arrow', 'triangle', 'dot', 'diamond']);
const fontSize = num(1, 2_000);

const style = {
  stroke: colour,
  fill: colour,
  fillStyle: z.enum(['none', 'hachure', 'cross', 'dots', 'solid']),
  strokeWidth: num(0, 500),
  strokeStyle: z.enum(['solid', 'dashed', 'dotted']),
  roughness: num(0, 10),
  opacity: num(0, 100),
} satisfies Record<keyof Style, z.ZodType>;

const base = {
  ...style,
  id,
  x: coord,
  y: coord,
  w: size,
  h: size,
  angle: num(-1_000, 1_000),
  seed: z.int(),
  groups: z.array(id).max(50),
  frame: id.nullable(),
  locked: flag,
  link: link.nullable(),
  z: z.string().regex(/^[A-Za-z0-9]{1,500}$/),
  version: count,
  nonce: z.int(),
  updated: count,
  deleted: flag,
};

const shape = z.object({
  ...base,
  type: z.literal('shape'),
  kind: z.enum([
    'rect', 'round', 'ellipse', 'diamond', 'triangle', 'parallelogram', 'hexagon', 'cylinder', 'document', 'cloud',
    'star', 'heart', 'speech',
  ]),
  title: bi,
  body: bi,
  font,
  fontSize,
  align,
  status: status.nullable(),
  badge: z.object({ status, text: bi, pos: z.enum(['te', 'bs']) }).nullable(),
});

const note = z.object({
  ...base,
  type: z.literal('note'),
  title: bi,
  body: bi,
  tag: text,
  font,
  fontSize,
  align,
  status: status.nullable(),
});

const words = z.object({
  ...base,
  type: z.literal('text'),
  text: bi,
  font,
  fontSize,
  align,
  autoWidth: flag,
  underline: flag,
});

const pen = z.object({
  ...base,
  type: z.literal('pen'),
  mode: z.enum(['pen', 'marker', 'reed']),
  pts: z
    .array(coord)
    .min(3)
    .max(MAX_POINTS * 3)
    .refine((pts) => pts.length % 3 === 0),
});

const binding = z.object({ id, fx: num(-100, 100), fy: num(-100, 100) });
const line = z.object({
  ...base,
  type: z.literal('line'),
  // Turning the finished line would tear its ends off what they hold on to. The points say where it runs.
  angle: num(-1_000, 1_000).transform(() => 0),
  pts: z
    .array(coord)
    .min(4)
    .max(MAX_POINTS * 2)
    .refine((pts) => pts.length % 2 === 0),
  kind: z.enum(['flow', 'return', 'resubmit', 'sync', 'plain']),
  routing: z.enum(['curve', 'straight', 'elbow']),
  bend: coord,
  startHead: head,
  endHead: head,
  start: binding.nullable(),
  end: binding.nullable(),
  label: bi,
  labelAt: num(0, 1),
  fontSize,
});

const frame = z.object({ ...base, type: z.literal('frame'), title: bi });

const image = z.object({ ...base, type: z.literal('image'), fileId, alt: bi });

const legend = z.object({ ...base, type: z.literal('legend') });

const timeline = z.object({
  ...base,
  type: z.literal('timeline'),
  title: bi,
  items: z.array(z.object({ id, title: bi, body: bi, status })).max(200),
});

const span = num(0, FAR);
const table = z
  .object({
    ...base,
    type: z.literal('table'),
    cells: z.array(z.array(bi)),
    cols: z.array(span).min(1).max(100),
    rows: z.array(span).min(1).max(500),
    header: flag,
    font,
    fontSize,
  })
  // A missing cell would crash whoever draws the table.
  .refine((t) => t.cells.length === t.rows.length && t.cells.every((row) => row.length === t.cols.length));

/** The least a pushed element must have, so that an answer can name it. */
export const namedSchema = z.object({ el: z.looseObject({ id: z.string().max(200) }) });

/** The stored copy a pushed element was made from. */
export const copySchema = z.object({ version: z.int(), nonce: z.int() }).nullable();

export const elementSchema = z.discriminatedUnion('type', [
  shape, note, words, pen, line, frame, image, legend, timeline, table,
]) satisfies z.ZodType<El>;

export const settingsSchema = z.object({
  baseLang: z.enum(['ar', 'en']),
  paper: z.enum(['dots', 'grid', 'lines', 'script', 'plain']),
  statusNames: z.partialRecord(status, z.object({ ar: z.string().max(200), en: z.string().max(200) })),
}) satisfies z.ZodType<DocSettings>;

/**
 * Too long a title is cut: refusing it would hold up the drawing itself. Spaces
 * stay, because the answer goes back into a field someone may still be typing in.
 */
const title = z.string().transform((s) => s.slice(0, MAX_TITLE));

export const createSchema: z.ZodType<CreateRequest> = z.object({ id, title, settings: settingsSchema });

export const patchSchema: z.ZodType<PatchRequest> = z.object({
  title: title.optional(),
  starred: flag.optional(),
  trashed: flag.optional(),
});

export const shareSchema: z.ZodType<ShareRequest> = z.object({
  mode: z.enum(['off', 'view', 'edit']),
  rotate: flag.optional(),
});

const MAX_NAME = 120;
export const versionSchema = z.object({ name: z.string().trim().min(1).max(MAX_NAME) });

const presenceSchema: z.ZodType<Presence> = z.object({
  name: z.string().transform((s) => s.slice(0, 60)),
  color: colour,
  cursor: z.object({ x: coord, y: coord }).nullable(),
  // Selecting everything on a big board is fine; the others see the first ones.
  selection: z
    .array(id)
    .max(MAX_ELEMENTS)
    .transform((ids) => ids.slice(0, 200)),
});

/** Elements are judged one by one later, so that a broken one does not hold up the others. */
/** Names like these are kept for AI apps, which come through /mcp. */
const browser = id.refine((name) => !name.startsWith('ai-'));

export const syncSchema = z.object({
  client: id,
  since: count,
  after: id.optional(),
  push: id.optional(),
  elements: z.array(z.unknown()).max(MAX_ELEMENTS).optional(),
  title: title.optional(),
  settings: settingsSchema.optional(),
  was: z.object({ title: title.optional(), settings: settingsSchema.optional() }).optional(),
  presence: presenceSchema.optional(),
});
export type SyncInput = z.infer<typeof syncSchema>;
/** What a browser may send. */
export const browserSyncSchema = syncSchema.extend({ client: browser });

const MAGIC: [mime: string, test: (b: Uint8Array) => boolean][] = [
  ['image/png', (b) => [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => b[i] === v)],
  ['image/jpeg', (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff],
  ['image/webp', (b) => ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 12) === 'WEBP'],
];
const ascii = (b: Uint8Array, from: number, to: number) => String.fromCharCode(...b.subarray(from, to));

/** The type the bytes themselves show. What the sender claims is not used. */
export const sniffImage = (bytes: Uint8Array): string | null => MAGIC.find(([, test]) => test(bytes))?.[0] ?? null;
