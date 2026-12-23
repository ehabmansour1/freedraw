import { requireUser } from '@/server/access';
import { getAuth } from '@/server/auth';
import { HttpError } from '@/server/errors';
import { json, route } from '@/server/http';
import { issueCode, recoveryState } from '@/server/recovery';

const DAY = 24 * 60 * 60_000;

export const GET = route(async ({ who }) => json(await recoveryState(requireUser(who))));

/**
 * Makes a new code. Whoever holds the code owns the account, so a browser that
 * was left signed in is not enough: the person must have signed in within a day.
 */
export const POST = route(
  async ({ req }) => {
    const auth = await getAuth();
    const current = await auth.api.getSession({ headers: req.headers, query: { disableCookieCache: true } });
    if (!current) throw new HttpError(401, 'unauthorized');
    if (Date.now() - new Date(current.session.createdAt).getTime() > DAY) return json({ error: 'not_fresh' }, 403);
    return json({ code: await issueCode(current.user.id) });
  },
  { anonymous: true },
);
