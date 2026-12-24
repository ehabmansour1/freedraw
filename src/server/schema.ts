import { blob, index, integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import type { DocSettings } from '@/engine/types';
import type { Presence, ShareMode } from '@/sync/types';

/* -------------------------------------------------------------- Better Auth */

const date = (name: string) => integer(name, { mode: 'timestamp_ms' });
const owner = () => text('user_id').notNull().references(() => user.id, { onDelete: 'cascade' });

export const user = sqliteTable('user', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: integer('email_verified', { mode: 'boolean' }).notNull().default(false),
  image: text('image'),
  createdAt: date('created_at').notNull(),
  updatedAt: date('updated_at').notNull(),
});

export const session = sqliteTable(
  'session',
  {
    id: text('id').primaryKey(),
    expiresAt: date('expires_at').notNull(),
    token: text('token').notNull().unique(),
    createdAt: date('created_at').notNull(),
    updatedAt: date('updated_at').notNull(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    userId: owner(),
  },
  (t) => [index('session_user').on(t.userId)],
);

export const account = sqliteTable(
  'account',
  {
    id: text('id').primaryKey(),
    accountId: text('account_id').notNull(),
    providerId: text('provider_id').notNull(),
    userId: owner(),
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    accessTokenExpiresAt: date('access_token_expires_at'),
    refreshTokenExpiresAt: date('refresh_token_expires_at'),
    scope: text('scope'),
    password: text('password'),
    createdAt: date('created_at').notNull(),
    updatedAt: date('updated_at').notNull(),
  },
  (t) => [index('account_user').on(t.userId)],
);

export const verification = sqliteTable(
  'verification',
  {
    id: text('id').primaryKey(),
    identifier: text('identifier').notNull(),
    value: text('value').notNull(),
    expiresAt: date('expires_at').notNull(),
    createdAt: date('created_at').notNull(),
    updatedAt: date('updated_at').notNull(),
  },
  (t) => [index('verification_identifier').on(t.identifier)],
);

export const passkey = sqliteTable(
  'passkey',
  {
    id: text('id').primaryKey(),
    name: text('name'),
    publicKey: text('public_key').notNull(),
    userId: owner(),
    credentialID: text('credential_id').notNull(),
    counter: integer('counter').notNull(),
    deviceType: text('device_type').notNull(),
    backedUp: integer('backed_up', { mode: 'boolean' }).notNull(),
    transports: text('transports'),
    createdAt: date('created_at'),
    aaguid: text('aaguid'),
  },
  (t) => [index('passkey_user').on(t.userId), index('passkey_credential').on(t.credentialID)],
);

export const rateLimit = sqliteTable('rate_limit', {
  id: text('id').primaryKey(),
  key: text('key').notNull().unique(),
  count: integer('count').notNull(),
  lastRequest: integer('last_request').notNull(),
});

/** One recovery code per account. Only its slow hash is kept; the code itself was shown once. */
export const recovery = sqliteTable('recovery', {
  userId: text('user_id').primaryKey().references(() => user.id, { onDelete: 'cascade' }),
  hash: text('hash').notNull(),
  createdAt: integer('created_at').notNull(),
});

/** Failed sign-ins and recoveries, counted per account and per address. Times are epoch milliseconds. */
export const attempt = sqliteTable(
  'attempt',
  {
    /** Purpose and a digest of the address: neither mail nor IP addresses are stored. */
    key: text('key').primaryKey(),
    count: integer('count').notNull(),
    /** The count starts over after this. */
    until: integer('until').notNull(),
  },
  (t) => [index('attempt_until').on(t.until)],
);

/* ------------------------------------------------------------------- boards */

/** Times are epoch milliseconds of the server clock. */
export const drawing = sqliteTable(
  'drawing',
  {
    id: text('id').primaryKey(),
    ownerId: text('owner_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    settings: text('settings', { mode: 'json' }).$type<DocSettings>().notNull(),
    rev: integer('rev').notNull().default(0),
    /** Highest rev among purged tombstones. A cursor below it may have missed a deletion. */
    purgedRev: integer('purged_rev').notNull().default(0),
    /** The rev at which people had left the board before AI apps changed it. null: a person changed it last. */
    personRev: integer('person_rev'),
    starred: integer('starred', { mode: 'boolean' }).notNull().default(false),
    shareMode: text('share_mode').$type<ShareMode>().notNull().default('off'),
    shareToken: text('share_token').unique(),
    count: integer('count').notNull().default(0),
    /** What the elements, pictures, thumbnail and versions take, see storage.ts. */
    bytes: integer('bytes').notNull().default(0),
    thumbRev: integer('thumb_rev').notNull().default(0),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
    trashedAt: integer('trashed_at'),
    /** Last automatic snapshot, or the creation of the board. */
    snapshotAt: integer('snapshot_at').notNull(),
    /** Normalised title and board text for the search box. */
    titleKey: text('title_key').notNull(),
    search: text('search').notNull().default(''),
  },
  (t) => [
    index('drawing_owner').on(t.ownerId, t.updatedAt),
    // Adds up an account without reading its boards, whose search text is long.
    index('drawing_bytes').on(t.ownerId, t.bytes),
  ],
);

const board = () => text('drawing_id').notNull().references(() => drawing.id, { onDelete: 'cascade' });

/** `data` is the element as JSON and stays last, so scans never read past the small columns. */
export const element = sqliteTable(
  'element',
  {
    drawingId: board(),
    id: text('id').notNull(),
    rev: integer('rev').notNull(),
    version: integer('version').notNull(),
    nonce: integer('nonce').notNull(),
    deleted: integer('deleted', { mode: 'boolean' }).notNull(),
    /** Server time of the last accepted change; tombstones age by it. */
    changedAt: integer('changed_at').notNull(),
    search: text('search').notNull(),
    data: text('data').notNull(),
  },
  (t) => [primaryKey({ columns: [t.drawingId, t.id] }), index('element_rev').on(t.drawingId, t.rev)],
);

export const presence = sqliteTable(
  'presence',
  {
    drawingId: board(),
    client: text('client').notNull(),
    seenAt: integer('seen_at').notNull(),
    data: text('data', { mode: 'json' }).$type<Presence>().notNull(),
  },
  (t) => [primaryKey({ columns: [t.drawingId, t.client] }), index('presence_seen').on(t.seenAt)],
);

/**
 * What the last push of each browser achieved. When an answer gets lost the push
 * comes again, and by then somebody else may have built on what it stored.
 */
export const receipt = sqliteTable(
  'receipt',
  {
    drawingId: board(),
    client: text('client').notNull(),
    push: text('push').notNull(),
    /** Ids of the stored elements. */
    elements: text('elements', { mode: 'json' }).$type<string[]>().notNull(),
    title: integer('title', { mode: 'boolean' }).notNull(),
    settings: integer('settings', { mode: 'boolean' }).notNull(),
    seenAt: integer('seen_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.drawingId, t.client] })],
);

export const version = sqliteTable(
  'version',
  {
    id: text('id').primaryKey(),
    drawingId: board(),
    /** null: automatic. */
    name: text('name'),
    rev: integer('rev').notNull(),
    count: integer('count').notNull(),
    createdAt: integer('created_at').notNull(),
    /** Shows what a person had before an AI app changed it. The newest of these outlast the other automatic ones. */
    guard: integer('guard', { mode: 'boolean' }).notNull().default(false),
    /** Ids of the pictures it shows, so they are not cleaned up. */
    files: text('files', { mode: 'json' }).$type<string[]>().notNull(),
    /** Gzipped VersionContent. */
    data: blob('data', { mode: 'buffer' }).notNull(),
  },
  (t) => [index('version_drawing').on(t.drawingId, t.createdAt)],
);

export const file = sqliteTable(
  'file',
  {
    drawingId: board(),
    id: text('id').notNull(),
    mime: text('mime').notNull(),
    createdAt: integer('created_at').notNull(),
    data: blob('data', { mode: 'buffer' }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.drawingId, t.id] })],
);

/** Files of the site itself that may not lie in the public repository, see scripts/ui-font.ts. */
export const siteFile = sqliteTable('site_file', {
  name: text('name').primaryKey(),
  data: blob('data', { mode: 'buffer' }).notNull(),
});

export const thumb = sqliteTable('thumb', {
  drawingId: text('drawing_id').primaryKey().references(() => drawing.id, { onDelete: 'cascade' }),
  mime: text('mime').notNull(),
  data: blob('data', { mode: 'buffer' }).notNull(),
});
