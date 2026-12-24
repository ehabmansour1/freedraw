import { and, eq, sql } from 'drizzle-orm';
import { getEl, type EditorState } from '@/editor/store';
import { resolver } from '@/editor/actions/units';
import { boundsOf, center } from '@/engine/geometry';
import type { Box } from '@/engine/types';
import type { Presence } from '@/sync/types';
import { getDb } from '../db';
import { PRESENCE_TTL } from '../limits';
import { describeError } from '../log';
import { presence } from '../schema';
import { forgetGone } from '../sync-write';
import type { Work } from './work';

/**
 * Shows an AI app on the open board like another person: its name, what it
 * works on, and a pointer that others can follow. A browser says every few
 * seconds that it is still there; an app only speaks when it calls a tool, so
 * it is remembered for longer.
 */

const COLOUR = '#6741d9';
const MINUTE = 60_000;
const STAYS = MINUTE;
/** While it presents, there may be a lot to say about one slide. */
const PRESENTS = 15 * MINUTE;
/** More would be old news by the time a browser asks. */
const MOST_TURNS = 10;

export interface Sight {
  /** What it works on. */
  ids?: string[];
  /** The part of the board it points at, in BASE space. */
  box?: Box | null;
}

const nameOf = ({ permit }: Work) => `${permit.app.slice(0, 40) || 'AI'} (AI)`;

interface Cue {
  look?: Box;
  turn?: string;
}

/** Two calls at the same moment must not lose what one of them said, so the slower one starts over. */
async function write(work: Work, boardId: string, sight: Sight, cue: Cue = {}): Promise<void> {
  for (let left = 5; left > 0; left--) if (await tryWrite(work, boardId, sight, cue)) return;
}

async function tryWrite(work: Work, boardId: string, { ids = [], box }: Sight, cue: Cue): Promise<boolean> {
  const db = await getDb();
  const now = Date.now();
  const [old] = await db
    .select({ data: presence.data, seenAt: presence.seenAt })
    .from(presence)
    .where(and(eq(presence.drawingId, boardId), eq(presence.client, work.client)));
  const last = old?.data;
  // The next call often comes before any browser has asked, so what was said a moment ago is said again.
  const recent = <T extends { key: number }>(said: T | undefined) => (said && said.key > now - PRESENCE_TTL ? said : undefined);
  const turns = (last?.turns ?? []).filter(recent);
  const key = Math.max(now, ...(last?.turns ?? []).map((t) => t.key + 1), (last?.look?.key ?? 0) + 1);
  const look = cue.look ? { key, box: cue.look } : recent(last?.look);
  if (cue.turn) turns.push({ key, to: cue.turn });
  const data: Presence = {
    name: nameOf(work), color: COLOUR, cursor: box ? center(box) : null, selection: ids.slice(0, 200),
    ...(look && { look }), ...(turns.length && { turns: turns.slice(-MOST_TURNS) }),
  };
  const until = now + (cue.turn && cue.turn !== 'end' ? PRESENTS : STAYS);
  // Other work in between does not end a presentation.
  const seenAt = cue.turn === 'end' ? until : Math.max(until, old?.seenAt ?? 0);
  const [stored] = await db.batch([
    db
      .insert(presence)
      .values({ drawingId: boardId, client: work.client, seenAt, data })
      .onConflictDoUpdate({ target: [presence.drawingId, presence.client], set: { seenAt, data }, setWhere: last ? eq(presence.data, last) : sql`false` })
      .returning({ client: presence.client }),
    forgetGone(db, now),
  ]);
  return stored.length > 0;
}

/** After a tool has done its work. Nobody waits for this, and nothing depends on it. */
export const appear = (work: Work, boardId: string, sight: Sight) =>
  work.later(() => write(work, boardId, sight).catch((error: unknown) => console.error(`[mcp] ${describeError(error)}`)));

/** Asks everybody who goes along with the app to look at one place. */
export const pointAt = (work: Work, boardId: string, box: Box, ids: string[] = []) => write(work, boardId, { box, ids }, { look: box });

/** The same for the first slide of a presentation, without a pointer: nothing may cover the slide. */
export const beginAt = (work: Work, boardId: string, box: Box) => write(work, boardId, {}, { look: box });

/** Turns the slides of the owner's running presentation. The pointer goes away, so that nothing covers the new slide. */
export const turnSlide = (work: Work, boardId: string, turn: string) => write(work, boardId, {}, { turn });

/** Where these items are together. */
export function boxOfItems(s: EditorState, ids: readonly string[]): Box | null {
  return boundsOf(ids.flatMap((id) => getEl(s, id) ?? []), resolver(s));
}
