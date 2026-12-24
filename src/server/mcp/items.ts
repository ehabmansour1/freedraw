import { z } from 'zod';
import { MAX_POINTS } from '../limits';
import { SIDES } from './path';
import { colour, COLOURS, extent, itemId, lineKind, place, point, status, words } from './words';

/** The fields of the items on a board, as the drawing and editing tools take them. */

const SHAPES = [
  'rect', 'round', 'ellipse', 'diamond', 'triangle', 'parallelogram', 'hexagon', 'cylinder', 'document', 'cloud', 'star', 'heart', 'speech',
] as const;
const HEADS = ['none', 'arrow', 'triangle', 'dot', 'diamond'] as const;

const look = {
  color: colour.optional().describe('Of the outline, the letters or the stroke'),
  fill: z.union([z.literal('none'), colour]).optional(),
  fillStyle: z.enum(['none', 'hachure', 'cross', 'dots', 'solid']).optional(),
  strokeWidth: z.number().min(0.5).max(60).optional(),
  strokeStyle: z.enum(['solid', 'dashed', 'dotted']).optional(),
  roughness: z.number().min(0).max(3).optional().describe('0 is clean, 1 hand-drawn, 2 very loose'),
  opacity: z.number().min(5).max(100).optional(),
};

const milestone = z.strictObject({ title: words, body: words.optional(), status: status.optional() });

/** What an item says and looks like. Which fields mean something depends on its type. */
const content = {
  title: words.optional().describe('Heading of a shape, note, frame or timeline'),
  body: words.optional().describe('Smaller text under the heading of a shape or note'),
  text: words.optional().describe('The words of a text item'),
  label: words.optional().describe('On an arrow'),
  tag: z.string().max(200).optional().describe('Small line at the bottom of a note, such as a date'),
  shape: z.enum(SHAPES).optional(),
  status: status.nullable().optional().describe('Colours a shape or note by its state, in place of "fill" and "color"; null takes it off'),
  badge: z
    .strictObject({ text: words.optional(), status: status.optional(), corner: z.enum(['top_end', 'bottom_start']).optional() })
    .nullable()
    .optional()
    .describe('Small label on a corner of a shape, top_end by default'),
  ...look,
  font: z.enum(['hand', 'pen', 'sans', 'naskh', 'mono']).optional().describe('hand is handwriting and the default'),
  fontSize: z.number().min(6).max(400).optional(),
  align: z.enum(['start', 'center', 'end']).optional(),
  underline: z.boolean().optional(),
  link: z.string().max(2_048).nullable().optional().describe('Web or mailto address opened by a click'),
  angle: z.number().min(-360).max(360).optional().describe('Degrees, clockwise; for shapes, notes, texts, pictures and strokes'),
  locked: z.boolean().optional(),
  kind: lineKind.optional().describe('Meaning of an arrow: flow, return (red, dashed), resubmit (green, dashed), sync (blue, both ways), plain (a line without heads)'),
  routing: z.enum(['curve', 'straight', 'elbow']).optional(),
  startHead: z.enum(HEADS).optional(),
  endHead: z.enum(HEADS).optional(),
  from_side: z.enum(SIDES).optional().describe('Where an arrow leaves its first item; by itself it takes the nearest place'),
  to_side: z.enum(SIDES).optional(),
  label_at: z.number().min(0).max(1).optional().describe('Place of the words along an arrow, 0.5 by default'),
  mode: z.enum(['pen', 'marker', 'reed']).optional().describe('Of a pen stroke: reed is the Arabic calligraphy pen'),
};

const pts = z
  .array(z.union([point, z.tuple([...point.def.items, z.number().min(0).max(1)])]))
  .max(MAX_POINTS);

export const newItem = z.strictObject({
  type: z.enum(['shape', 'note', 'text', 'arrow', 'frame', 'table', 'timeline', 'pen', 'legend']),
  ref: itemId.optional().describe('A name for this item in this call, so that from, to, near, in and contains can point at it'),
  x: place.x.optional().describe('Left edge on the board, also inside a frame. Leave x and y out to have a free place chosen'),
  y: place.y.optional().describe('Top edge; y grows downwards'),
  w: extent.optional(),
  h: extent.optional().describe('Grows by itself when the text needs more'),
  near: z
    .strictObject({
      item: itemId,
      side: z.enum(['next', 'before', 'above', 'below']).default('next').describe('next is where reading goes on: to the left on an Arabic board'),
      gap: z.number().min(0).max(5_000).optional(),
    })
    .optional()
    .describe('Place it beside another item instead of giving x and y'),
  in: itemId.optional().describe('Frame it belongs to'),
  ...content,
  from: itemId.optional().describe('Arrow starts at this item and follows it when it moves'),
  to: itemId.optional().describe('Arrow ends at this item'),
  points: pts.optional().describe('Of a pen stroke, a free arrow, or the bends of an arrow between two items: [x, y] on the board; a pen stroke may add its pressure, 0 to 1'),
  contains: z.array(itemId).max(500).optional().describe('Items a frame is drawn around'),
  cells: z.array(z.array(words).min(1).max(40)).min(1).max(200).optional().describe('Rows of a table; the first cell stands where reading starts'),
  header: z.boolean().optional().describe('First row of a table is its header; true by default'),
  milestones: z.array(milestone).min(1).max(60).optional().describe('Of a timeline, in order'),
});
export type NewItem = z.infer<typeof newItem>;

export const itemChange = z.strictObject({
  id: itemId,
  x: place.x.optional().describe('New left edge. What is in a frame moves with it; the rest of a group does not'),
  y: place.y.optional(),
  w: extent.optional(),
  h: extent.optional(),
  in: itemId.nullable().optional().describe('Frame to put it in; null takes it out'),
  ...content,
  from: itemId.nullable().optional().describe('Item an arrow starts at; null lets go of it'),
  to: itemId.nullable().optional(),
  points: pts.nullable().optional().describe('New bends of an arrow, or a new pen stroke; null lets an arrow run directly'),
  alt: words.optional().describe('Description of a picture'),
});
export type ItemChange = z.infer<typeof itemChange>;
export type Content = Pick<ItemChange, keyof typeof content>;

export const ABOUT_ITEMS = [
  'Texts: {"ar": "…", "en": "…"}, or a plain string, which goes to the side of its letters. Every text can have both sides, and the reader switches. A side that is not given stays as it was, so name the side to replace what is shown; "" clears both.',
  `Colours: ${COLOURS}, or #rrggbb. Status: done (green), ready (blue), progress (yellow), blocked (red), rule (grey), plain.`,
  'Sizes are board units, about one pixel at 100%: a shape is 180 × 96 by default, a note 190 × 130.',
].join('\n');
