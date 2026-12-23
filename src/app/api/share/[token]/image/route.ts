import { HttpError } from '@/server/errors';
import { image, route } from '@/server/http';
import { findSharePicture } from '@/server/share';
import { fallbackPicture } from '@/server/share-fallback';

/** Fetched by the link previews of chat apps, which send no cookies or headers. */
const PREVIEW = 'public, max-age=300';

export const GET = route<{ token: string }>(
  async ({ params }) => {
    const { found, picture } = await findSharePicture(params.token);
    if (!found) throw new HttpError(404, 'not_found');
    const { data, mime } = picture ?? fallbackPicture();
    return image(data, mime, PREVIEW);
  },
  { anonymous: true },
);
