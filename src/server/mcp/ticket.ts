import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { authSecret, siteUrl } from '../env';
import { MAX_TITLE } from '../limits';
import { area, extent, itemId, lang, place, theme, words } from './words';

/**
 * A link that does one thing for one app, for an hour: fetch a file, or hand
 * one in. Files are too long to go through the conversation with an AI app. The
 * link says what it is for and is signed, so nothing has to be stored; whether
 * the app is still connected is asked again when the link is used.
 */

export const download = z.strictObject({
  format: z.enum(['png', 'pdf', 'svg', 'html', 'freedraw']),
  language: lang.optional(),
  theme: theme.optional(),
  transparent: z.boolean().optional(),
  items: z.array(itemId).min(1).max(50).optional(),
  area: area.optional(),
  scale: z.number().min(0.25).max(4).optional(),
  one_page_per_frame: z.boolean().optional(),
});
export type Download = z.infer<typeof download>;

export const picturePlace = z.strictObject({
  x: place.x.optional(),
  y: place.y.optional(),
  w: extent.optional(),
  in: itemId.optional(),
  alt: words.optional(),
});
export type PicturePlace = z.infer<typeof picturePlace>;

const board = z.string();
const errand = z.discriminatedUnion('do', [
  z.object({ do: z.literal('download'), board, how: download }),
  z.object({ do: z.literal('picture'), board, how: picturePlace }),
  z.object({ do: z.literal('open'), title: z.string().max(MAX_TITLE).optional() }),
]);
export type Errand = z.infer<typeof errand>;

const ticket = z.object({ permit: z.string(), until: z.number(), errand });

const HOUR = 60 * 60_000;

/** The prefix keeps this signature from being good for anything else that is signed with the same key. */
const sign = (body: string) => createHmac('sha256', authSecret()).update(`ai-ticket.${body}`).digest('base64url');

export function giveTicket(permit: string, errand: Errand, now = Date.now()): { link: string; expires: string } {
  const until = now + HOUR;
  const body = Buffer.from(JSON.stringify({ permit, until, errand })).toString('base64url');
  return { link: `${siteUrl()}/api/ticket/${body}.${sign(body)}`, expires: new Date(until).toISOString() };
}

/** Null for a link that was changed, or is too old. */
export function readTicket(text: string, now = Date.now()): { permit: string; errand: Errand } | null {
  const [body, given = ''] = text.split('.');
  const [a, b] = [Buffer.from(sign(body)), Buffer.from(given)];
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  const { permit, until, errand } = ticket.parse(JSON.parse(Buffer.from(body, 'base64url').toString('utf8')));
  return until > now ? { permit, errand } : null;
}
