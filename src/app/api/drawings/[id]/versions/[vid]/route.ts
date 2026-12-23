import { openBoard } from '@/server/access';
import { rawJson, route } from '@/server/http';
import { readVersion } from '@/server/versions';

export const GET = route<{ id: string; vid: string }>(async ({ params, who }) => {
  const { board } = await openBoard(params.id, who, 'edit');
  return rawJson(await readVersion(board.id, params.vid));
});
