import { z } from 'zod';
import { addressOf, clearTries, RECOVER_ACCOUNT, RECOVER_ADDRESS, SIGN_IN, takeAttempt, tryAccount } from '@/server/attempts';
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
    const address = addressOf(req, options);
    const wait = (await takeAttempt(RECOVER_ADDRESS, address)) || (await tryAccount(RECOVER_ACCOUNT, email, address));
    if (wait) return json({ error: 'too_many', wait }, 429);
    const next = await recoverAccount(email, code, password);
    // Never says which half was wrong, or whether the account exists.
    if (!next) return json({ error: 'wrong_code' }, 400);
    await Promise.all([RECOVER_ACCOUNT, SIGN_IN].map((limit) => clearTries(limit, email, address)));
    return json({ code: next });
  },
  { anonymous: true },
);
