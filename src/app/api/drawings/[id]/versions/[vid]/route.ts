import { openBoard } from '@/server/access';
import { json, route, streamJson } from '@/server/http';
import { readVersion, removeVersion } from '@/server/versions';

type Params = { id: string; vid: string };

export const GET = route<Params>(async ({ params, who }) => {
  const { board } = await openBoard(params.id, who, 'edit');
  return streamJson(await readVersion(board.id, params.vid));
});

export const DELETE = route<Params>(
  async ({ params, who }) => {
    const { board } = await openBoard(params.id, who, 'owner');
    await removeVersion(board.id, params.vid);
    return json({ ok: true });
  },
  { fresh: true },
);
