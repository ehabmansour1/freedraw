import { openBoard } from '@/server/access';
import { patchBoard, removeBoard, toMeta } from '@/server/drawings';
import { json, readJson, route } from '@/server/http';
import { patchSchema } from '@/server/validate';

type Params = { id: string };

export const GET = route<Params>(async ({ params, who }) => {
  const { board, role } = await openBoard(params.id, who);
  return json({ item: toMeta(board, role), role });
});

// Both read the session afresh: a device that was just signed out must not throw a board away.
export const PATCH = route<Params>(
  async ({ req, params, who }) => json({ item: await patchBoard(params.id, who, await readJson(req, patchSchema)) }),
  { fresh: true },
);

export const DELETE = route<Params>(
  async ({ params, who }) => {
    await removeBoard(params.id, who);
    return json({ ok: true });
  },
  { fresh: true },
);
