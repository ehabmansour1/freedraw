import type { ApiErrorCode } from '@/sync/types';
import { HttpError } from '../errors';
import { describeError } from '../log';

/** Something the AI app should know and can act on. Its message is sent as it stands. */
export class Problem extends Error {}

/** Some of the changes were stored before something went wrong. `cause`: what it was. */
export class PartSaved extends Problem {}

const MEANS: Record<ApiErrorCode, string> = {
  bad_request: 'The request was not understood. Check the values.',
  unauthorized: 'This account no longer exists.',
  forbidden: 'This is not allowed.',
  read_only: 'This board can only be read.',
  not_found: 'There is no such board on this account. Call freedraw_list_boards for the ids.',
  conflict: 'This id is taken.',
  not_trashed: 'Only boards in the trash can be deleted.',
  trashed: 'This board is in the trash. Call freedraw_restore_board first.',
  too_large: 'This is too large.',
  limit: 'There is no room left, on this board or in this account. Something has to be deleted first, by the person themselves if it is a whole board.',
  unsupported: 'This kind of file is not supported.',
  busy: 'Too many requests. Wait a minute, then go on.',
  server: 'Something went wrong on the server. Try again in a moment.',
};

/** What to tell the AI app. Errors that nobody expected are logged here and never sent, because they can hold content. */
export function explain(error: unknown, tool: string): string {
  if (error instanceof Problem) return error.message;
  if (error instanceof HttpError) return MEANS[error.code];
  console.error(`[mcp] ${tool} ${describeError(error)}`);
  return MEANS.server;
}
