import { cimd } from '@better-auth/cimd';
import { fetchClientMetadataResource } from '@better-auth/cimd/node';
import { mcp } from '@better-auth/mcp';
import { passkey } from '@better-auth/passkey';
import { waitUntil } from '@vercel/functions';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { APIError, createAuthMiddleware } from 'better-auth/api';
import { jwt } from 'better-auth/plugins/jwt';
import { addressOf, clearTries, SIGN_IN, tryAccount } from './attempts';
import { deleteBoardsOf } from './cleanup';
import { disconnectAll, forgetUnusedApps, SCOPES } from './connections';
import { getDb, type Db } from './db';
import { authSecret, googleKeys, isProduction, mailKeys, mcpUrl, siteUrl, trustedOrigins } from './env';
import { describeError } from './log';
import { sendResetMail } from './mail';
import { cleanName, shorten } from './names';
import * as schema from './schema';
import * as oauthSchema from './schema-oauth';

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const APP_NAME = 'رسم حُر';

/** Parts of the OAuth plugin that nothing here uses: what is not there cannot be misused. */
const UNUSED = [
  '/token',
  '/oauth2/continue',
  '/oauth2/userinfo',
  '/oauth2/end-session',
  '/oauth2/public-client-prelogin',
  ...['create-client', 'get-client', 'get-clients', 'update-client', 'delete-client', 'client/rotate-secret', 'client/rotate-keys'].map((path) => `/oauth2/${path}`),
  // Connected apps are listed and disconnected by /api/connections, which also ends their tokens.
  ...['get-consent', 'get-consents', 'update-consent', 'delete-consent'].map((path) => `/oauth2/${path}`),
];

/**
 * An app that was allowed once would get a new key without a question. But an app
 * on somebody's computer cannot prove that it is the same one, so another
 * program could use its name. Only the answer on our own page goes through.
 */
function askEveryTime(request: Request | undefined) {
  if (request && new URL(request.url).pathname.endsWith('/oauth2/consent')) return;
  return { context: { query: { prompt: 'consent' } } };
}

/** What an app says about itself when it registers. Anybody may do that, so it must not be a way to fill the database. */
const MAX_APP = 8_000;

function refuseLongIntroduction(body: unknown) {
  if (Buffer.byteLength(JSON.stringify(body ?? null)) <= MAX_APP) return;
  throw new APIError('BAD_REQUEST', { error: 'invalid_client_metadata', error_description: 'The metadata is too long' });
}

function createAuth(db: Db) {
  const google = googleKeys();
  const url = siteUrl();
  return betterAuth({
    appName: APP_NAME,
    baseURL: url,
    secret: authSecret(),
    trustedOrigins: trustedOrigins(),
    database: drizzleAdapter(db, { provider: 'sqlite', schema: { ...schema, ...oauthSchema } }),
    disabledPaths: UNUSED,

    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      autoSignIn: true,
      requireEmailVerification: false,
      revokeSessionsOnPasswordReset: true,
      // Whoever got in with the old password may have connected an app of their own.
      onPasswordReset: async ({ user }) => disconnectAll(user.id),
      resetPasswordTokenExpiresIn: HOUR,
      // Without mail keys the endpoint answers that resetting is not available.
      ...(mailKeys() && {
        sendResetPassword: async (mail: { user: { email: string }; url: string }) =>
          sendResetMail(mail.user.email, mail.url),
      }),
    },
    socialProviders: google ? { google } : {},
    plugins: [
      passkey({
        rpID: new URL(url).hostname,
        rpName: APP_NAME,
        // Signing in without typing an address needs a passkey that knows its account.
        authenticatorSelection: { residentKey: 'required', userVerification: 'preferred' },
      }),
      // Signs the tokens of AI apps. Without the option it would also sign one on every visit.
      jwt({ disableSettingJwtHeader: true }),
      // Lets AI apps ask a person for access to their boards, see docs/ARCHITECTURE.md.
      mcp({
        loginPage: '/connect/start',
        consentPage: '/connect',
        resource: mcpUrl(),
        scopes: [...SCOPES],
        grantTypes: ['authorization_code', 'refresh_token'],
        // Any AI app may introduce itself. That gives it nothing until a person says yes.
        allowDynamicClientRegistration: true,
        allowUnauthenticatedClientRegistration: true,
        clientRegistrationDefaultApplicationType: 'infer',
        clientPrivileges: () => false,
        // Apps like Claude and ChatGPT come from a few addresses for all their people.
        rateLimit: {
          token: { window: MINUTE, max: 300 },
          authorize: { window: MINUTE, max: 100 },
          register: { window: MINUTE, max: 30 },
        },
      }),
      cimd({ fetchClientMetadataResource, metadataProfile: 'mcp-2026-07-28', metadataStaleIfError: '24h' }),
    ],

    session: {
      expiresIn: 60 * DAY,
      updateAge: DAY,
      cookieCache: { enabled: true, maxAge: 5 * MINUTE },
    },

    user: {
      deleteUser: { enabled: true, beforeDelete: (user) => deleteBoardsOf(user.id) },
    },
    // Pictures are not shown anywhere, and a long one would not fit in the session cookie.
    databaseHooks: {
      user: {
        create: {
          before: async (user) => ({ data: { ...user, name: cleanName(user.name, user.email), image: null } }),
        },
        update: {
          // The result is laid over the request, so undefined means "leave it as it is".
          before: async (change) => ({ data: { name: shorten(change.name ?? '') || undefined, image: null } }),
        },
      },
    },

    rateLimit: {
      enabled: isProduction(),
      storage: 'database',
      window: MINUTE,
      max: 100,
      // A whole classroom shares one address, so these allow more than the default 3 in 10 seconds.
      // Guessing one account's password is stopped by the hooks below.
      customRules: {
        '/sign-in/*': { window: MINUTE, max: 30 },
        '/sign-up/*': { window: MINUTE, max: 30 },
        '/request-password-reset': { window: 10 * MINUTE, max: 5 },
        // Asked on every visit and mostly answered from the cookie: counting would cost more.
        '/get-session': false,
        // The same few lines for everybody.
        '/.well-known/**': false,
      },
    },

    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path === '/oauth2/authorize') return askEveryTime(ctx.request);
        if (ctx.path === '/oauth2/register') return refuseLongIntroduction(ctx.body);
        if (ctx.path !== '/sign-in/email' || typeof ctx.body?.email !== 'string') return;
        const wait = await tryAccount(SIGN_IN, ctx.body.email, addressOf(ctx.request ?? ctx.headers, ctx.context.options));
        if (!wait) return;
        // The same header as the limits per address, so the page reads one.
        const headers = { 'X-Retry-After': String(wait) };
        throw new APIError('TOO_MANY_REQUESTS', { code: 'TOO_MANY_ATTEMPTS', message: 'Too many attempts' }, headers);
      }),
      after: createAuthMiddleware(async (ctx) => {
        // Apps that are described by a document never register, but every app comes for a new token now and then.
        if (ctx.path === '/oauth2/register' || ctx.path === '/oauth2/token') waitUntil(forgetUnusedApps());
        // There is a new session when all others were ended. Apps have access without a session, so they are ended here.
        if (ctx.path === '/change-password' && ctx.context.newSession) await disconnectAll(ctx.context.newSession.user.id);
        if (ctx.path !== '/sign-in/email' || !ctx.context.newSession) return;
        await clearTries(SIGN_IN, ctx.context.newSession.user.email, addressOf(ctx.request ?? ctx.headers, ctx.context.options));
      }),
    },

    advanced: {
      backgroundTasks: { handler: waitUntil },
      // The default is off under a test runner, where the check should be tested too.
      disableOriginCheck: false,
    },
    telemetry: { enabled: false },
    // Unexpected errors go to our own handler: the default prints them with the query values.
    onAPIError: { throw: true, errorURL: `${url}/connect/error` },
    logger: {
      level: 'warn',
      log: (level, message, ...details: unknown[]) => {
        const errors = details.filter((d) => d instanceof Error).map(describeError);
        console[level === 'error' ? 'error' : 'warn'](['[auth]', message, ...errors].join(' '));
      },
    },
  });
}

export type Auth = ReturnType<typeof createAuth>;

let auth: Promise<Auth> | undefined;

/** Made on first use, because the environment is not complete while building. */
export function getAuth(): Promise<Auth> {
  auth ??= getDb()
    .then(createAuth)
    .catch((error) => {
      auth = undefined;
      throw error;
    });
  return auth;
}
