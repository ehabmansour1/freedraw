import { passkey } from '@better-auth/passkey';
import { waitUntil } from '@vercel/functions';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { APIError, createAuthMiddleware } from 'better-auth/api';
import { addressOf, clearTries, SIGN_IN, tryAccount } from './attempts';
import { deleteBoardsOf } from './cleanup';
import { getDb, type Db } from './db';
import { authSecret, googleKeys, isProduction, mailKeys, siteUrl, trustedOrigins } from './env';
import { describeError } from './log';
import { sendResetMail } from './mail';
import { cleanName, shorten } from './names';
import * as schema from './schema';

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const APP_NAME = 'رسم حُر';

function createAuth(db: Db) {
  const google = googleKeys();
  const url = siteUrl();
  return betterAuth({
    appName: APP_NAME,
    baseURL: url,
    secret: authSecret(),
    trustedOrigins: trustedOrigins(),
    database: drizzleAdapter(db, { provider: 'sqlite', schema }),

    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      autoSignIn: true,
      requireEmailVerification: false,
      revokeSessionsOnPasswordReset: true,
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
      },
    },

    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path !== '/sign-in/email' || typeof ctx.body?.email !== 'string') return;
        const wait = await tryAccount(SIGN_IN, ctx.body.email, addressOf(ctx.request ?? ctx.headers, ctx.context.options));
        if (!wait) return;
        // The same header as the limits per address, so the page reads one.
        const headers = { 'X-Retry-After': String(wait) };
        throw new APIError('TOO_MANY_REQUESTS', { code: 'TOO_MANY_ATTEMPTS', message: 'Too many attempts' }, headers);
      }),
      after: createAuthMiddleware(async (ctx) => {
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
    onAPIError: { throw: true },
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
