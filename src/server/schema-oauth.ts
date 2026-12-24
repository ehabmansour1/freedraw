import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { session, user } from './schema';

/**
 * AI apps that people connected to their account, and what they were allowed.
 * The OAuth plugin of Better Auth reads and writes these tables and looks them
 * up by these names. It compares them with its own list before every request
 * about the account, so a missing column breaks signing in, too.
 */

const date = (name: string) => integer(name, { mode: 'timestamp_ms' });
const flag = (name: string) => integer(name, { mode: 'boolean' });
/** Lists and objects. The plugin turns them into JSON itself, so the column must not do it again. */
const json = text;

/** Keys that sign the access tokens. The private half is encrypted with the secret of the site. */
export const jwks = sqliteTable('jwks', {
  id: text('id').primaryKey(),
  publicKey: text('public_key').notNull(),
  privateKey: text('private_key').notNull(),
  createdAt: date('created_at').notNull(),
  expiresAt: date('expires_at'),
  alg: text('alg'),
  crv: text('crv'),
});

/** An app, as it described itself. Anyone may register one, so nothing in here is checked. */
export const oauthClient = sqliteTable(
  'oauth_client',
  {
    id: text('id').primaryKey(),
    clientId: text('client_id').notNull().unique(),
    clientSecret: text('client_secret'),
    /** Set when the app is described by a document at an address of its own. */
    clientDiscoveryId: text('client_discovery_id'),
    disabled: flag('disabled').default(false),
    skipConsent: flag('skip_consent'),
    enableEndSession: flag('enable_end_session'),
    subjectType: text('subject_type'),
    scopes: json('scopes'),
    clientCredentialsScopes: json('client_credentials_scopes'),
    userId: text('user_id').references(() => user.id, { onDelete: 'cascade' }),
    createdAt: date('created_at'),
    updatedAt: date('updated_at'),
    name: text('name'),
    uri: text('uri'),
    icon: text('icon'),
    contacts: json('contacts'),
    tos: text('tos'),
    policy: text('policy'),
    softwareId: text('software_id'),
    softwareVersion: text('software_version'),
    softwareStatement: text('software_statement'),
    redirectUris: json('redirect_uris').notNull(),
    postLogoutRedirectUris: json('post_logout_redirect_uris'),
    backchannelLogoutUri: text('backchannel_logout_uri'),
    backchannelLogoutSessionRequired: flag('backchannel_logout_session_required'),
    tokenEndpointAuthMethod: text('token_endpoint_auth_method'),
    applicationType: text('application_type'),
    jwks: text('jwks'),
    jwksUri: text('jwks_uri'),
    grantTypes: json('grant_types'),
    responseTypes: json('response_types'),
    requirePKCE: flag('require_pkce'),
    dpopBoundAccessTokens: flag('dpop_bound_access_tokens').default(false),
    referenceId: text('reference_id'),
    metadata: json('metadata'),
    /** Ours: somebody used it once, so it is kept when nobody is connected any more. */
    usedAt: date('used_at'),
  },
  (t) => [index('oauth_client_user').on(t.userId)],
);

/** What tokens are good for: one row, the address of /mcp. */
export const oauthResource = sqliteTable('oauth_resource', {
  id: text('id').primaryKey(),
  identifier: text('identifier').notNull().unique(),
  name: text('name').notNull(),
  accessTokenTtl: integer('access_token_ttl'),
  refreshTokenTtl: integer('refresh_token_ttl'),
  signingAlgorithm: text('signing_algorithm'),
  signingKeyId: text('signing_key_id'),
  allowedScopes: json('allowed_scopes'),
  customClaims: json('custom_claims'),
  dpopBoundAccessTokensRequired: flag('dpop_bound_access_tokens_required').default(false),
  disabled: flag('disabled').default(false),
  createdAt: date('created_at'),
  updatedAt: date('updated_at'),
  policyVersion: integer('policy_version').default(1),
  metadata: json('metadata'),
});

const client = () => text('client_id').notNull().references(() => oauthClient.clientId, { onDelete: 'cascade' });

export const oauthClientResource = sqliteTable(
  'oauth_client_resource',
  {
    id: text('id').primaryKey(),
    clientId: client(),
    resourceId: text('resource_id').notNull().references(() => oauthResource.identifier, { onDelete: 'cascade' }),
    metadata: json('metadata'),
    createdAt: date('created_at'),
  },
  (t) => [uniqueIndex('oauth_client_resource_pair').on(t.clientId, t.resourceId), index('oauth_client_resource_resource').on(t.resourceId)],
);

/**
 * What both kinds of tokens have in common. Only digests of the tokens are stored.
 * A function, because a column belongs to the first table that takes it.
 */
const grant = () => ({
  id: text('id').primaryKey(),
  token: text('token').notNull().unique(),
  clientId: client(),
  // Signing out does not end the connection of an app; disconnecting it does.
  sessionId: text('session_id').references(() => session.id, { onDelete: 'set null' }),
  referenceId: text('reference_id'),
  authorizationCodeId: text('authorization_code_id'),
  resources: json('resources'),
  requestedUserInfoClaims: json('requested_user_info_claims'),
  scopes: json('scopes').notNull(),
  confirmation: json('confirmation'),
  expiresAt: date('expires_at').notNull(),
  createdAt: date('created_at').notNull(),
  revoked: date('revoked'),
});

export const oauthRefreshToken = sqliteTable(
  'oauth_refresh_token',
  {
    ...grant(),
    userId: text('user_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
    rotatedAt: date('rotated_at'),
    rotationReplayResponse: text('rotation_replay_response'),
    rotationReplayExpiresAt: date('rotation_replay_expires_at'),
    authTime: date('auth_time'),
  },
  (t) => [
    index('oauth_refresh_token_client').on(t.clientId),
    index('oauth_refresh_token_session').on(t.sessionId),
    index('oauth_refresh_token_user').on(t.userId),
    index('oauth_refresh_token_code').on(t.authorizationCodeId),
  ],
);

export const oauthAccessToken = sqliteTable(
  'oauth_access_token',
  {
    ...grant(),
    userId: text('user_id').references(() => user.id, { onDelete: 'cascade' }),
    refreshId: text('refresh_id').references(() => oauthRefreshToken.id, { onDelete: 'cascade' }),
  },
  (t) => [
    index('oauth_access_token_client').on(t.clientId),
    index('oauth_access_token_session').on(t.sessionId),
    index('oauth_access_token_user').on(t.userId),
    index('oauth_access_token_code').on(t.authorizationCodeId),
    index('oauth_access_token_refresh').on(t.refreshId),
  ],
);

/** One person allowed one app. Without this row the app is out, whatever tokens it holds. */
export const oauthConsent = sqliteTable(
  'oauth_consent',
  {
    id: text('id').primaryKey(),
    clientId: client(),
    userId: text('user_id').references(() => user.id, { onDelete: 'cascade' }),
    referenceId: text('reference_id'),
    resources: json('resources'),
    requestedUserInfoClaims: json('requested_user_info_claims'),
    scopes: json('scopes').notNull(),
    createdAt: date('created_at').notNull(),
    updatedAt: date('updated_at').notNull(),
    /** Ours: the last call of the app, to within minutes. */
    usedAt: date('used_at'),
  },
  (t) => [index('oauth_consent_client').on(t.clientId), index('oauth_consent_user').on(t.userId)],
);

/** Ids of signed app proofs that were used already, so none works twice. */
export const oauthClientAssertion = sqliteTable('oauth_client_assertion', {
  id: text('id').primaryKey(),
  expiresAt: date('expires_at').notNull(),
});
