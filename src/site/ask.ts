import type { AuthFailure } from './auth-messages';

/**
 * One shape for every answer about the account. Better Auth returns `{ data,
 * error }`, throws when there is no network, and says how long to wait in a
 * header only; our own routes answer `{ error }`.
 */
export type Answer<T> = { data: T; failure: null } | { data: null; failure: AuthFailure };

interface ClientOptions {
  onError(context: { response: Response }): void;
}
interface ClientResult<T> {
  data: T | null;
  error: { code?: string; status: number } | null;
}

export async function ask<T>(call: (options: ClientOptions) => Promise<ClientResult<T>>): Promise<Answer<T>> {
  let wait: number | undefined;
  try {
    const { data, error } = await call({
      onError: ({ response }) => {
        wait = Number(response.headers.get('X-Retry-After')) || undefined;
      },
    });
    if (error) return { data: null, failure: { code: error.code, status: error.status, wait } };
    return { data: data as T, failure: null };
  } catch {
    return { data: null, failure: {} };
  }
}

export async function askApi<T>(method: 'GET' | 'POST' | 'DELETE', path: string, body?: object): Promise<Answer<T>> {
  try {
    const res = await fetch(path, {
      method,
      ...(body && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    });
    const answer = (await res.json()) as T & { error?: string; wait?: number };
    if (res.ok) return { data: answer, failure: null };
    return { data: null, failure: { code: answer.error, status: res.status, wait: answer.wait } };
  } catch {
    return { data: null, failure: {} };
  }
}

export const askRecovery = <T>(method: 'GET' | 'POST', path = '', body?: object) => askApi<T>(method, `/api/recovery${path}`, body);
