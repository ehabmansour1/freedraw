import { requireUser } from '@/server/access';
import { findApp } from '@/server/connections';
import { HttpError } from '@/server/errors';
import { json, route } from '@/server/http';

/** Who is asking for access, for the page /connect. */
export const GET = route(async ({ req, who }) => {
  requireUser(who);
  const query = new URL(req.url).searchParams;
  const [app, redirect] = [query.get('app'), query.get('redirect')];
  if (!app || !redirect) throw new HttpError(400, 'bad_request');
  return json(await findApp(app, redirect));
});
