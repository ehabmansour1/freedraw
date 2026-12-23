import { HttpError } from '@/server/errors';
import { json, route } from '@/server/http';
import { findShare } from '@/server/share';

export const GET = route<{ token: string }>(
  async ({ params }) => {
    const share = await findShare(params.token);
    if (!share) throw new HttpError(404, 'not_found');
    return json(share);
  },
  { anonymous: true },
);
