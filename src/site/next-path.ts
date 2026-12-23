/** Where people go after signing in when no page sent them. */
export const HOME = '/boards';

/**
 * Reads ?next=. Only a page of this site is accepted: anything else could send
 * people who have just typed their password to a copy of it. The address goes
 * through the URL parser, because browsers also read //host, /\host and tabs
 * inside an address as another site.
 */
export function nextPath(next: string | null | undefined): string {
  if (!next?.startsWith('/')) return HOME;
  const here = 'https://here.invalid';
  if (!URL.canParse(next, here)) return HOME;
  const url = new URL(next, here);
  // "/x/..//host" is a path of this site that turns into "//host" once it is resolved.
  if (url.origin !== here || /^\/(?:\/|(?:login|api)(?:\/|$))/.test(url.pathname)) return HOME;
  return url.pathname + url.search + url.hash;
}

export type LoginMode = 'in' | 'up' | 'recover' | 'reset';

export function loginPath(mode: LoginMode, next?: string): string {
  const query = new URLSearchParams();
  if (mode !== 'in') query.set('mode', mode);
  if (next && next !== HOME) query.set('next', next);
  return query.size ? `/login?${query}` : '/login';
}
