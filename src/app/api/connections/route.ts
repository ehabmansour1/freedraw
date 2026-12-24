import { z } from 'zod';
import { requireUser } from '@/server/access';
import { disconnect, listConnections } from '@/server/connections';
import { json, readJson, route } from '@/server/http';

/** AI apps that may work on the boards of this account. */
export const GET = route(async ({ who }) => json({ items: await listConnections(requireUser(who)) }));

/** The id of an app may be a whole address, so it comes in the body. */
const goneSchema = z.strictObject({ id: z.string().min(1).max(2_000) });

export const DELETE = route(
  async ({ req, who }) => {
    const userId = requireUser(who);
    await disconnect(userId, (await readJson(req, goneSchema)).id);
    return json({ ok: true });
  },
  { fresh: true },
);
