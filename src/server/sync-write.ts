import { and, eq, sql, type SQL } from 'drizzle-orm';
import { normalizeSearch } from '@/engine/text';
import type { DocSettings, El } from '@/engine/types';
import type { Copy, Presence } from '@/sync/types';
import type { Board } from './access';
import type { Db, Statement } from './db';
import { elementText } from './element-text';
import { KEEP_RECEIPTS, MAX_ELEMENTS, MAX_SEARCH, PRESENCE_TTL } from './limits';
import { attempt, drawing, element, presence, receipt } from './schema';
import { elementBytes } from './storage';
import { idList, type Claim, type StoredRow } from './sync-read';

/**
 * Every write of the sync route. The decisions were made from an earlier read,
 * so each statement checks again that nothing changed in between.
 */

/** An element to store, and the stored copy it replaces. */
export interface Winner {
  el: El;
  base: Copy | null;
}

export interface MetaChange<T> {
  to: T;
  /** Stored value this may replace; undefined replaces whatever is there. */
  from: T | undefined;
}

export interface Changes {
  winners: Winner[];
  /** Takes the board out of the trash. */
  revive?: boolean;
  title?: MetaChange<string>;
  settings?: MetaChange<DocSettings>;
}

export const hasChanges = (c: Changes) => c.winners.length > 0 || c.title !== undefined || c.settings !== undefined;

/** `byApp`: an AI app made the changes, and not a person. */
export function pushStatements(db: Db, board: Board, c: Changes, stored: Map<string, StoredRow>, now: number, byApp = false): Statement[] {
  const self = eq(drawing.id, board.id);
  // Counting only the pushed rows, before and after, spares reading the whole board.
  const pushed = and(eq(element.drawingId, board.id), sql`${element.id} in ${idList(c.winners.map((w) => w.el.id))}`);
  const live = sql`(select count(*) from ${element} where ${pushed} and ${element.deleted} = 0)`;
  const bytes = sql`(select coalesce(sum(${elementBytes}), 0) from ${element} where ${pushed})`;

  const guarded = <T>(column: SQL, change: MetaChange<T>, to: SQL, from: SQL) =>
    change.from === undefined ? to : sql`case when ${from} then ${to} else ${column} end`;
  const titleIs = sql`${drawing.title} = ${c.title?.from ?? ''}`;
  // The stored text of the settings is exactly what this turns the parsed ones back into.
  const settingsAre = sql`${drawing.settings} = ${JSON.stringify(c.settings?.from ?? null)}`;

  const bump = db
    .update(drawing)
    .set({
      rev: sql`${drawing.rev} + 1`,
      personRev: byApp ? sql`coalesce(${drawing.personRev}, ${drawing.rev})` : null,
      updatedAt: now,
      ...(c.title && {
        title: guarded(sql`${drawing.title}`, c.title, sql`${c.title.to}`, titleIs),
        titleKey: guarded(sql`${drawing.titleKey}`, c.title, sql`${normalizeSearch(c.title.to)}`, titleIs),
      }),
      ...(c.settings && {
        settings: guarded(sql`${drawing.settings}`, c.settings, sql`${JSON.stringify(c.settings.to)}`, settingsAre),
      }),
      ...(c.revive && { trashedAt: null }),
      ...(c.winners.length > 0 && { count: sql`${drawing.count} - ${live}`, bytes: sql`${drawing.bytes} - ${bytes}` }),
    })
    .where(self);
  if (!c.winners.length) return [bump];

  const rows = c.winners.map(({ el, base }) => {
    const text = el.deleted ? '' : normalizeSearch(elementText(el));
    return [el.id, el.version, el.nonce, el.deleted ? 1 : 0, text, el, base?.version ?? null, base?.nonce ?? null];
  });
  const words = rows.some(([id, , , , text]) => text !== (stored.get(String(id))?.search ?? ''));

  // A row that is gone can only be a forgotten deletion, and editing beats deleting.
  const upsert = db.run(sql`
    insert into ${element} (drawing_id, id, rev, version, nonce, deleted, changed_at, search, data)
    select ${board.id}, p.value ->> '$[0]', (select rev from ${drawing} where id = ${board.id}),
      p.value ->> '$[1]', p.value ->> '$[2]', p.value ->> '$[3]', ${now}, p.value ->> '$[4]', p.value -> '$[5]'
    from json_each(${JSON.stringify(rows)}) as p
    left join ${element} as old on old.drawing_id = ${board.id} and old.id = p.value ->> '$[0]'
    where old.id is null or (old.version = p.value ->> '$[6]' and old.nonce = p.value ->> '$[7]')
    on conflict (drawing_id, id) do update set
      rev = excluded.rev, version = excluded.version, nonce = excluded.nonce, deleted = excluded.deleted,
      changed_at = excluded.changed_at, search = excluded.search, data = excluded.data`);

  const total = sql`${drawing.count} + ${live}`;
  const tally = db
    .update(drawing)
    .set({
      // NULL breaks NOT NULL and with it the whole transaction, which is the
      // only way a batch can stop itself when the board would get too big.
      count: sql`case when ${total} > ${MAX_ELEMENTS} and ${total} > ${board.count} then null else ${total} end`,
      bytes: sql`${drawing.bytes} + ${bytes}`,
      ...(words && {
        search: sql`coalesce((
          select substr(group_concat(${element.search}, ' '), 1, ${MAX_SEARCH}) from ${element}
          where ${element.drawingId} = ${board.id} and ${element.search} <> ''), '')`,
      }),
    })
    .where(self);
  return [bump, upsert, tally];
}

export interface Ticket {
  client: string;
  push: string;
  claims: Claim[];
  title?: string;
  settings?: DocSettings;
}

/** Notes what this push achieved. A repeated push adds to its own note and never shortens it. */
export function receiptStatement(db: Db, id: string, t: Ticket, now: number): Statement {
  return db.run(sql`
    insert into ${receipt} (drawing_id, client, push, elements, title, settings, seen_at)
    select ${id}, ${t.client}, ${t.push},
      (select json_group_array(e.id) from json_each(${JSON.stringify(t.claims)}) as p cross join ${element} as e
        where e.drawing_id = ${id} and e.id = p.value ->> '$[0]'
          and e.version = p.value ->> '$[1]' and e.nonce = p.value ->> '$[2]'),
      ${t.title === undefined ? sql`0` : sql`(select title = ${t.title} from ${drawing} where id = ${id})`},
      ${t.settings === undefined ? sql`0` : sql`(select settings = ${JSON.stringify(t.settings)} from ${drawing} where id = ${id})`},
      ${now}
    where true
    on conflict (drawing_id, client) do update set
      elements = case when receipt.push <> excluded.push then excluded.elements else (
        select json_group_array(value) from (
          select value from json_each(receipt.elements) union select value from json_each(excluded.elements))) end,
      title = case when receipt.push <> excluded.push then excluded.title else max(receipt.title, excluded.title) end,
      settings = case when receipt.push <> excluded.push then excluded.settings else max(receipt.settings, excluded.settings) end,
      push = excluded.push, seen_at = excluded.seen_at`);
}

/** Needed when a browser pushes for the first time: only then there is one more. */
export const forgetReceipts = (db: Db, id: string): Statement =>
  db.run(sql`
    delete from ${receipt} where drawing_id = ${id} and client not in (
      select client from ${receipt} where drawing_id = ${id} order by seen_at desc limit ${KEEP_RECEIPTS})`);

/** Counts one push; a finished window starts over. */
export const countStatement = (db: Db, key: string, window: number, now: number): Statement =>
  db
    .insert(attempt)
    .values({ key, count: 1, until: now + window })
    .onConflictDoUpdate({
      target: attempt.key,
      set: {
        count: sql`case when ${attempt.until} <= ${now} then 1 else ${attempt.count} + 1 end`,
        until: sql`case when ${attempt.until} <= ${now} then ${now + window} else ${attempt.until} end`,
      },
    });

export function presenceStatements(db: Db, id: string, client: string, data: Presence, now: number): Statement[] {
  const row = { seenAt: now, data };
  return [
    db
      .insert(presence)
      .values({ drawingId: id, client, ...row })
      .onConflictDoUpdate({ target: [presence.drawingId, presence.client], set: row }),
    forgetGone(db, now),
  ];
}

/** Everybody, on any board, who has not been heard of for a while. */
export const forgetGone = (db: Db, now: number) => db.delete(presence).where(sql`${presence.seenAt} < ${now - PRESENCE_TTL}`);
