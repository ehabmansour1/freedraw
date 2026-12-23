import { openBoard } from '@/server/access';
import { readThumb, saveThumb } from '@/server/files';
import { image, IMMUTABLE, json, readBody, route } from '@/server/http';
import { MAX_THUMB } from '@/server/limits';
import { countUpload } from '@/server/throttle';

type Params = { id: string };

/** `?v=<thumbRev>` names one picture for good; without it the browser has to ask again. */
export const GET = route<Params>(async ({ req, params, who }) => {
  const { data, mime } = await readThumb(params.id, who);
  return image(data, mime, new URL(req.url).searchParams.has('v') ? IMMUTABLE : 'private, no-cache');
});

export const PUT = route<Params>(async ({ req, params, who }) => {
  await openBoard(params.id, who, 'edit');
  await countUpload(who, params.id);
  return json({ thumbRev: await saveThumb(params.id, await readBody(req, MAX_THUMB)) });
});
