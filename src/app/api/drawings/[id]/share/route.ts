import { json, readJson, route } from '@/server/http';
import { shareBoard } from '@/server/share';
import { countSharing } from '@/server/throttle';
import { shareSchema } from '@/server/validate';

export const POST = route<{ id: string }>(
  async ({ req, params, who }) => {
    const input = await readJson(req, shareSchema);
    await countSharing(who, params.id);
    return json({ item: await shareBoard(params.id, who, input) });
  },
  { fresh: true },
);
