import { rawJson, readJson, route } from '@/server/http';
import { syncBoard } from '@/server/sync';
import { browserSyncSchema } from '@/server/validate';

export const POST = route<{ id: string }>(async ({ req, params, who }) =>
  rawJson(await syncBoard(params.id, who, await readJson(req, browserSyncSchema))),
);
