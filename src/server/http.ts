import { unstable_rethrow } from 'next/navigation';
import type { z } from 'zod';
import type { ApiErrorCode } from '@/sync/types';
import { identify, type Caller } from './access';
import { HttpError } from './errors';
import { MAX_BODY } from './limits';
import { describeError, safePath } from './log';

const failure = (status: number, error: ApiErrorCode) => json({ error }, status);

/** Answers are personal or change at once, so nothing may keep them unless a handler says so. */
const JSON_HEADERS = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, no-store' };

export function json(body: unknown, status = 200): Response {
  return rawJson(JSON.stringify(body), status);
}

/** For a body that is JSON already, such as a board of stored elements. */
export function rawJson(body: string, status = 200): Response {
  return new Response(body, { status, headers: JSON_HEADERS });
}

/**
 * For JSON that is stored gzipped. It is unpacked while it is sent, because the
 * hosting refuses finished answers over 4.5 MB, but not streams. Sending it
 * packed is no way: Next removes Content-Encoding from what a route returns.
 */
export function streamJson(gzipped: Uint8Array<ArrayBuffer>): Response {
  const body = new Blob([gzipped]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(body, { headers: JSON_HEADERS });
}

export function image(data: Uint8Array<ArrayBuffer>, mime: string, cache: string): Response {
  return new Response(data, {
    headers: { 'Content-Type': mime, 'Cache-Control': cache, 'X-Content-Type-Options': 'nosniff' },
  });
}

/** A picture that never changes at its address, but belongs to one reader only. */
export const IMMUTABLE = 'private, max-age=31536000, immutable';

/**
 * Cookies travel with requests that other sites start. Browsers say where a
 * request came from in Sec-Fetch-Site, older ones only in Origin; a caller that
 * sends neither is not a browser and carries nobody's cookies.
 */
function checkSameSite(req: Request) {
  const site = req.headers.get('sec-fetch-site');
  if (site) {
    if (site !== 'same-origin' && site !== 'none') throw new HttpError(403, 'forbidden');
    return;
  }
  const origin = req.headers.get('origin');
  if (!origin) return;
  const host = req.headers.get('host') ?? new URL(req.url).host;
  if (!URL.canParse(origin) || new URL(origin).host !== host) throw new HttpError(403, 'forbidden');
}

/** Reads the body, giving up as soon as it is too long whatever Content-Length claimed. */
export async function readBody(req: Request, max: number): Promise<Uint8Array<ArrayBuffer>> {
  if (Number(req.headers.get('content-length')) > max) throw new HttpError(413, 'too_large');
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (req.body) {
    const reader = req.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > max) {
        await reader.cancel();
        throw new HttpError(413, 'too_large');
      }
      chunks.push(value);
    }
  }
  const body = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    body.set(chunk, at);
    at += chunk.byteLength;
  }
  return body;
}

export async function readJson<T>(req: Request, schema: z.ZodType<T>): Promise<T> {
  const text = new TextDecoder().decode(await readBody(req, MAX_BODY));
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new HttpError(400, 'bad_request');
  }
  const result = schema.safeParse(value);
  if (!result.success) throw new HttpError(400, 'bad_request');
  return result.data;
}

export function serverError(req: Request, error: unknown): Response {
  console.error(`[api] ${req.method} ${safePath(req.url)} ${describeError(error)}`);
  return failure(500, 'server');
}

export interface Call<P> {
  req: Request;
  params: P;
  who: Caller;
}

interface RouteOptions {
  /** Read the session from the database, so one that was just revoked cannot act. */
  fresh?: boolean;
  /** The answer is the same for everyone, so it is not mixed with anybody's cookies. */
  anonymous?: boolean;
}

const NOBODY = { who: { userId: null, token: null }, cookies: [] };

const READS = new Set(['GET', 'HEAD']);

/** Wraps a route handler with the cross-site check, the caller and error answers. */
export function route<P = Record<string, never>>(
  handler: (call: Call<P>) => Promise<Response>,
  options: RouteOptions = {},
) {
  return async (req: Request, context: { params: Promise<P> }): Promise<Response> => {
    try {
      if (!READS.has(req.method)) checkSameSite(req);
      const { who, cookies } = options.anonymous ? NOBODY : await identify(req.headers, options.fresh);
      const res = await handler({ req, params: await context.params, who });
      for (const cookie of cookies) res.headers.append('Set-Cookie', cookie);
      return res;
    } catch (error) {
      unstable_rethrow(error);
      if (error instanceof HttpError) return failure(error.status, error.code);
      return serverError(req, error);
    }
  };
}
