import { openBoard } from '@/server/access';
import { HttpError } from '@/server/errors';
import { readFile, saveFile } from '@/server/files';
import { image, IMMUTABLE, json, readBody, route } from '@/server/http';
import { MAX_IMAGE } from '@/server/limits';
import { countUpload } from '@/server/throttle';
import { fileId } from '@/server/validate';

type Params = { id: string; fid: string };

export const GET = route<Params>(async ({ params, who }) => {
  const { data, mime } = await readFile(params.id, params.fid, who);
  return image(data, mime, IMMUTABLE);
});

export const PUT = route<Params>(async ({ req, params, who }) => {
  if (!fileId.safeParse(params.fid).success) throw new HttpError(400, 'bad_request');
  await openBoard(params.id, who, 'edit');
  await countUpload(who, params.id);
  await saveFile(params.id, params.fid, await readBody(req, MAX_IMAGE));
  return json({ ok: true });
});
