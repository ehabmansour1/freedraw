import { z } from 'zod';
import type { Bi, Lang } from '@/engine/types';
import { LINE_KINDS, STATUS_KEYS } from '@/engine/theme';
import { MAX_TEXT, MAX_TITLE } from '../limits';

/** What the tools understand. The descriptions are all that an AI app knows about the values. */

/* -------------------------------------------------------------------- text */

const ARABIC = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFC]/;
const LETTER = /\p{L}/u;

const side = z.string().max(MAX_TEXT);

/** Explained once in the description of a tool: repeated at every field it would fill pages. */
export const words = z.union([side, z.strictObject({ ar: side.optional(), en: side.optional() })]);
export type Words = z.infer<typeof words>;

/** Which side a plain text belongs to: Arabic letters decide, and without any letters the language of the board. */
export const langOfText = (text: string, lang: Lang): Lang => (ARABIC.test(text) ? 'ar' : LETTER.test(text) ? 'en' : lang);

/** The text with what is new; a side that is not named stays as it was. */
export function writeWords(old: Bi, given: Words, lang: Lang): Bi {
  if (typeof given !== 'string') return { ar: given.ar ?? old.ar, en: given.en ?? old.en };
  // Clearing a text means both sides, or the other language would show up in its place.
  return given === '' ? { ar: '', en: '' } : { ...old, [langOfText(given, lang)]: given };
}

export const newWords = (given: Words | undefined, lang: Lang): Bi => writeWords({ ar: '', en: '' }, given ?? {}, lang);

/* ----------------------------------------------------------------- colours */

/** The palette of the app, so that what an AI app draws goes with everything else. */
const INKS = {
  ink: '#1e1e1e', red: '#e03131', orange: '#f08c00', yellow: '#f08c00', green: '#2f9e44', blue: '#1971c2', purple: '#6741d9', pink: '#c2255c',
  grey: '#868e96', gray: '#868e96', black: '#1e1e1e', white: '#ffffff',
};
const TINTS = {
  white: '#ffffff', red: '#ffc9c9', orange: '#ffd8a8', yellow: '#ffec99', green: '#b2f2bb', blue: '#a5d8ff', purple: '#d0bfff', pink: '#fcc2d7',
  grey: '#dee2e6', gray: '#dee2e6', black: '#1e1e1e', ink: '#1e1e1e',
};
type ColourName = keyof typeof INKS;

export const COLOURS = ['ink', 'red', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'grey', 'white'].join(', ');
export const colour = z
  .string()
  .refine((c) => Object.hasOwn(INKS, c.toLowerCase()) || /^#[0-9a-f]{6}$/i.test(c), `Use one of ${COLOURS}, or a colour like #1971c2.`);

const from = (names: Record<ColourName, string>) => (c: string) => (names[c.toLowerCase() as ColourName] ?? c).toLowerCase();
/** Strong, for lines and letters. */
export const inkOf = from(INKS);
/** Soft, for areas with text on them. */
export const tintOf = from(TINTS);

/* --------------------------------------------------------------- addresses */

const ID = /^[A-Za-z0-9_-]{1,40}$/;
const BOARD_LINK = /\/d\/([A-Za-z0-9_-]{1,40})(?:[/?#]|$)/;

export const board = z
  .string()
  .max(500)
  .transform((s) => BOARD_LINK.exec(s)?.[1] ?? s.trim())
  .refine((s) => ID.test(s), 'This is no board id. Call freedraw_list_boards for the ids.')
  .describe('Id of the board, or its link (…/d/<id>)');

export const itemId = z.string().regex(/^[A-Za-z0-9_-]{1,40}$/);
export const itemIds = z.array(itemId).min(1).max(1_000);

export const versionId = z.string().regex(/^[A-Za-z0-9_-]{1,40}$/);

export const boardTitle = z.string().trim().min(1).max(MAX_TITLE);
export const lang = z.enum(['ar', 'en']);
export const theme = z.enum(['light', 'dark', 'chalk']).describe('chalk is a green blackboard');
export const status = z.enum(STATUS_KEYS);
export const lineKind = z.enum(LINE_KINDS);

const coord = z.number().min(-1e6).max(1e6);
export const place = { x: coord, y: coord };
export const extent = z.number().min(4).max(100_000);
export const area = z.strictObject({ x: coord, y: coord, w: extent, h: extent }).describe('A part of the board, in board units');
export const point = z.tuple([coord, coord]);
