import { requireUser } from '@/server/access';
import { createBoard, listBoards, type ListView } from '@/server/drawings';
import { json, readJson, route } from '@/server/http';
import { createSchema } from '@/server/validate';

const isView = (s: string | null): s is ListView => s === 'all' || s === 'starred' || s === 'trash';

export const GET = route(async ({ req, who }) => {
  const query = new URL(req.url).searchParams;
  const view = query.get('view');
  const items = await listBoards(requireUser(who), isView(view) ? view : 'all', query.get('q') ?? '');
  return json({ items });
});

export const POST = route(async ({ req, who }) => {
  const userId = requireUser(who);
  return json({ item: await createBoard(userId, await readJson(req, createSchema)) });
});
