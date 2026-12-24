import type { ApiError, ApiErrorCode } from './types';

/** Requests to our own server. They never throw: no answer at all has the status 0. */
export type Reply<T> = { ok: true; data: T } | Refusal;

export interface Refusal {
  ok: false;
  /** 0 when the request may or may not have arrived. */
  status: number;
  code: ApiErrorCode | null;
}

export interface ApiOptions {
  body?: unknown;
  /** Raw bytes instead of a JSON body. */
  bytes?: Blob | Uint8Array<ArrayBuffer>;
  /** Token of the share link the board was opened with. */
  token?: string;
  signal?: AbortSignal;
  /** The page may be closing. */
  leaving?: boolean;
}

const TIMEOUT = 30_000;
/** What a slow line carries. A large body gets the time it needs on top, or it would be cut off and sent again for ever. */
const BYTES_A_SECOND = 10_000;
/** Browsers refuse longer bodies on requests that outlive their page. */
const KEEPALIVE_BYTES = 60_000;

export async function api<T>(method: string, path: string, o: ApiOptions = {}): Promise<Reply<T>> {
  const res = await request(method, path, o);
  if (!res) return { ok: false, status: 0, code: null };
  try {
    const data: unknown = await res.json();
    if (res.ok) return { ok: true, data: data as T };
    return { ok: false, status: res.status, code: (data as Partial<ApiError>).error ?? null };
  } catch {
    // Cut off in the middle, or a page of the hosting instead of our answer.
    return { ok: false, status: res.ok ? 0 : res.status, code: null };
  }
}

/** Arabic letters take two bytes. */
const sizeOf = (body: string | Blob | Uint8Array | undefined) =>
  body === undefined ? 0 : typeof body === 'string' ? body.length * 2 : body instanceof Blob ? body.size : body.byteLength;

/** Aborts with whichever comes first, and with its reason. Safari before 17.4 has no AbortSignal.any. */
export function eitherSignal(a: AbortSignal, b: AbortSignal): AbortSignal {
  if ('any' in AbortSignal) return AbortSignal.any([a, b]);
  const either = new AbortController();
  for (const s of [a, b]) {
    if (s.aborted) either.abort(s.reason);
    else s.addEventListener('abort', () => either.abort(s.reason), { once: true });
  }
  return either.signal;
}

/** The raw answer, for pictures. null when there was none. */
export async function request(method: string, path: string, o: ApiOptions = {}): Promise<Response | null> {
  const body = o.bytes ?? (o.body === undefined ? undefined : JSON.stringify(o.body));
  const timeout = AbortSignal.timeout(TIMEOUT + Math.ceil(sizeOf(body) / BYTES_A_SECOND) * 1000);
  try {
    return await fetch(path, {
      method,
      body,
      headers: {
        ...(o.body !== undefined && { 'Content-Type': 'application/json' }),
        ...(o.token && { 'x-share-token': o.token }),
      },
      signal: o.signal ? eitherSignal(o.signal, timeout) : timeout,
      keepalive: !!o.leaving && (typeof body !== 'string' || sizeOf(body) < KEEPALIVE_BYTES),
    });
  } catch {
    return null;
  }
}
