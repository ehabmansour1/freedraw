import { openBoard } from '@/server/access';
import { json, readJson, route } from '@/server/http';
import { countVersion } from '@/server/throttle';
import { versionSchema } from '@/server/validate';
import { listVersions, saveVersion } from '@/server/versions';

type Params = { id: string };

/** The history shows things that were deleted, so a view-only link does not open it. */
export const GET = route<Params>(async ({ params, who }) => {
  const { board } = await openBoard(params.id, who, 'edit');
  return json({ items: await listVersions(board.id) });
});

export const POST = route<Params>(async ({ req, params, who }) => {
  const { board } = await openBoard(params.id, who, 'edit');
  const { name } = await readJson(req, versionSchema);
  await countVersion(who, params.id);
  return json({ item: await saveVersion(board, name) });
});
