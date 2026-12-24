import { createHash } from 'node:crypto';
import { and, eq, inArray, isNull, lt, notInArray, or, sql, type SQL } from 'drizzle-orm';
import type { AppInfo, Connection } from '@/sync/types';
import { takeAttempt } from './attempts';
import { getDb, type Db, type Statement } from './db';
import { HttpError } from './errors';
import { cleanLabel } from './names';
import { presence } from './schema';
import { oauthAccessToken, oauthClient, oauthClientAssertion, oauthClientResource, oauthConsent, oauthRefreshToken } from './schema-oauth';

/**
 * AI apps connected to an account. The row in `oauth_consent` is what lets an
 * app in: it is looked up on every call, so disconnecting works at once,
 * although the tokens themselves would be good for up to an hour.
 */

export const READ = 'boards:read';
export const WRITE = 'boards:write';
/** The last one lets an app stay connected, instead of asking again every hour. */
export const SCOPES = [READ, WRITE, 'offline_access'] as const;

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

const listed = (json: string | null): string[] => {
  try {
    const value: unknown = JSON.parse(json ?? '[]');
    return Array.isArray(value) ? value.filter((item) => typeof item === 'string') : [];
  } catch {
    return [];
  }
};

const LOCAL = /^(?:localhost|127(?:\.\d+){3}|\[::1\])$/;

/** The site an address belongs to; null for a program on the device, with an address like cursor:// or localhost. */
function siteOf(address: string): string | null {
  if (!URL.canParse(address)) return null;
  const { protocol, hostname } = new URL(address);
  return protocol === 'https:' && !LOCAL.test(hostname) ? hostname : null;
}

/**
 * Who is behind an app, as far as anybody can tell. What counts is the place
 * its keys are sent to. A program on the device has none; if it is described by
 * a document, that has an address, which is the id of the app.
 */
function aboutApp(clientId: string, name: string | null, redirectUris: string[]): AppInfo {
  const sites = [...new Set(redirectUris.map(siteOf))];
  return {
    name: cleanLabel(name ?? ''),
    site: sites.filter((site) => site !== null).join('، ') || siteOf(clientId),
    local: sites.includes(null),
  };
}

const consentOf = (userId: string, clientId: string) =>
  and(eq(oauthConsent.userId, userId), eq(oauthConsent.clientId, clientId));

export async function listConnections(userId: string): Promise<Connection[]> {
  const db = await getDb();
  const rows = await db
    .select({
      clientId: oauthConsent.clientId, scopes: oauthConsent.scopes, createdAt: oauthConsent.createdAt, usedAt: oauthConsent.usedAt,
      name: oauthClient.name, redirectUris: oauthClient.redirectUris,
    })
    .from(oauthConsent)
    .innerJoin(oauthClient, eq(oauthClient.clientId, oauthConsent.clientId))
    .where(eq(oauthConsent.userId, userId))
    .orderBy(sql`coalesce(${oauthConsent.usedAt}, ${oauthConsent.createdAt}) desc`);
  // Two answers at the same moment may leave two rows for one app.
  const seen = new Set<string>();
  return rows.flatMap(({ clientId, name, redirectUris, scopes, createdAt, usedAt }) => {
    if (seen.has(clientId)) return [];
    seen.add(clientId);
    return {
      id: clientId, ...aboutApp(clientId, name, listed(redirectUris)), canEdit: listed(scopes).includes(WRITE),
      createdAt: createdAt.getTime(), usedAt: usedAt?.getTime() ?? null,
    };
  });
}

/** Takes one app off an account, or all of them. `when`: only if this is true. */
export const endStatements = (db: Db, userId: string, clientId?: string, when?: SQL): [Statement, Statement, Statement] => {
  const of = (table: typeof oauthAccessToken | typeof oauthRefreshToken | typeof oauthConsent) =>
    and(eq(table.userId, userId), clientId === undefined ? undefined : eq(table.clientId, clientId), when);
  return [
    db.delete(oauthAccessToken).where(of(oauthAccessToken)),
    db.delete(oauthRefreshToken).where(of(oauthRefreshToken)),
    db.delete(oauthConsent).where(of(oauthConsent)),
  ];
};

/** Names an app among the devices of a board. Always the same, so that it finds its own last change. */
export const appDevice = (permitId: string) => `ai-${createHash('sha256').update(permitId).digest('hex').slice(0, 24)}`;

/** The app also disappears from the boards where it is still shown as somebody who is there. */
export async function disconnect(userId: string, clientId?: string): Promise<void> {
  const db = await getDb();
  const which = clientId === undefined ? eq(oauthConsent.userId, userId) : consentOf(userId, clientId);
  const permits = await db.select({ id: oauthConsent.id }).from(oauthConsent).where(which);
  await db.batch([
    ...endStatements(db, userId, clientId),
    db.delete(presence).where(inArray(presence.client, permits.map(({ id }) => appDevice(id)))),
  ]);
}

export const disconnectAll = (userId: string) => disconnect(userId);

/** Does an AI app have access to this account? Then its boards can change while nobody draws. */
export const connectedTo = (userId: SQL | string) =>
  sql<number>`exists (select 1 from ${oauthConsent} where ${oauthConsent.userId} = ${userId})`;

export interface Permit {
  /** Of this app on this account; names it wherever the account itself is not enough. */
  id: string;
  userId: string;
  app: string;
  canEdit: boolean;
  /** When the person said yes. Older tokens belong to a connection that was ended. */
  since: number;
}

/** How exactly "last used" is kept: writing it on every call would cost more than the call. */
const USED_EVERY = 5 * MINUTE;

/** What an app may do for a person now, or null when it was disconnected since it got its token. */
export const findPermit = (userId: string, clientId: string): Promise<Permit | null> => permitWhere(consentOf(userId, clientId));

/** The same for something the app was given earlier, such as a download link. */
export const permitById = (id: string): Promise<Permit | null> => permitWhere(eq(oauthConsent.id, id));

async function permitWhere(which: SQL | undefined): Promise<Permit | null> {
  const db = await getDb();
  const [row] = await db
    .select({
      id: oauthConsent.id, userId: oauthConsent.userId, clientId: oauthConsent.clientId, scopes: oauthConsent.scopes, usedAt: oauthConsent.usedAt,
      createdAt: oauthConsent.createdAt, name: oauthClient.name, disabled: oauthClient.disabled,
    })
    .from(oauthConsent)
    .innerJoin(oauthClient, eq(oauthClient.clientId, oauthConsent.clientId))
    .where(which);
  if (!row?.userId || row.disabled) return null;
  const now = Date.now();
  if (!row.usedAt || row.usedAt.getTime() < now - USED_EVERY) {
    const usedAt = new Date(now);
    await db.batch([
      db.update(oauthConsent).set({ usedAt }).where(eq(oauthConsent.id, row.id)),
      db.update(oauthClient).set({ usedAt }).where(eq(oauthClient.clientId, row.clientId)),
    ]);
  }
  const scopes = listed(row.scopes);
  if (!scopes.includes(READ)) return null;
  return { id: row.id, userId: row.userId, app: cleanLabel(row.name ?? ''), canEdit: scopes.includes(WRITE), since: row.createdAt.getTime() };
}

/**
 * The app that asks for access, for the page where the person decides. Only the
 * address of this very request counts: an app may have named others as well.
 */
export async function findApp(clientId: string, redirectUri: string): Promise<AppInfo> {
  const db = await getDb();
  const [row] = await db.select({ name: oauthClient.name }).from(oauthClient).where(eq(oauthClient.clientId, clientId));
  if (!row) throw new HttpError(404, 'not_found');
  return aboutApp(clientId, row.name, [redirectUri]);
}

/** An app may take its time between introducing itself and being allowed. */
const PATIENCE = 2 * DAY;
/** An app that was disconnected may be connected again, and still knows itself by the same id. */
const MEMORY = 365 * DAY;

/** Anyone can register apps, so those that nobody uses are forgotten, and old tokens with them. */
export async function forgetUnusedApps(now = Date.now()): Promise<void> {
  if (await takeAttempt({ purpose: 'forget-apps', max: 1, window: 60 * MINUTE }, 'everybody')) return;
  const db = await getDb();
  const over = new Date(now);
  const unused = db
    .select({ clientId: oauthClient.clientId })
    .from(oauthClient)
    .where(
      and(
        or(
          and(isNull(oauthClient.usedAt), lt(oauthClient.createdAt, new Date(now - PATIENCE))),
          lt(oauthClient.usedAt, new Date(now - MEMORY)),
        ),
        notInArray(oauthClient.clientId, db.select({ clientId: oauthConsent.clientId }).from(oauthConsent)),
      ),
    );
  await db.batch([
    db.delete(oauthAccessToken).where(or(lt(oauthAccessToken.expiresAt, over), inArray(oauthAccessToken.clientId, unused))),
    db.delete(oauthRefreshToken).where(or(lt(oauthRefreshToken.expiresAt, over), inArray(oauthRefreshToken.clientId, unused))),
    db.delete(oauthClientResource).where(inArray(oauthClientResource.clientId, unused)),
    db.delete(oauthClientAssertion).where(lt(oauthClientAssertion.expiresAt, over)),
    db.delete(oauthClient).where(inArray(oauthClient.clientId, unused)),
  ]);
}
