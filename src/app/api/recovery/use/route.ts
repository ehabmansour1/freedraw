import { getIP } from 'better-auth/api';
import { z } from 'zod';
import { RECOVER_ACCOUNT, RECOVER_ADDRESS, takeAttempt } from '@/server/attempts';
import { getAuth } from '@/server/auth';
import { json, readJson, route } from '@/server/http';
import { recoverAccount } from '@/server/recovery';

const body = z.object({
  email: z.string().min(3).max(320),
  code: z.string().min(1).max(64),
  password: z.string().min(8).max(128),
});

/** Sets a new password with the recovery code: `{ code }` is the next code. */
export const POST = route(
  async ({ req }) => {
    const { email, code, password } = await readJson(req, body);
    const { options } = await getAuth();
    const address = getIP(req, options) ?? 'unknown';
    const wait = (await takeAttempt(RECOVER_ADDRESS, address)) || (await takeAttempt(RECOVER_ACCOUNT, email));
    if (wait) return json({ error: 'too_many', wait }, 429);
    const next = await recoverAccount(email, code, password);
    // Never says which half was wrong, or whether the account exists.
    return next ? json({ code: next }) : json({ error: 'wrong_code' }, 400);
  },
  { anonymous: true },
);
