import type { ApiErrorCode } from '@/sync/types';

/** Ends a request with `{ error }`. Anything else that is thrown becomes a 500. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: ApiErrorCode,
  ) {
    super(code);
  }
}
