/**
 * The question of an AI app, as it travels through the address. The sign-in
 * service writes and signs it; the pages here only read it and hand it back.
 */

export interface AccessRequest {
  app: string;
  /** Where the answer goes. */
  redirect: string;
  wantsEdit: boolean;
  scopes: string[];
}

/** null: not a question that somebody may answer. A field that comes twice could show one app and allow another. */
export function readRequest(query: URLSearchParams): AccessRequest | null {
  const one = (name: string) => {
    const all = query.getAll(name);
    return all.length === 1 && all[0] ? all[0] : null;
  };
  const [app, redirect] = [one('client_id'), one('redirect_uri')];
  if (!app || !redirect || !one('sig') || query.getAll('scope').length > 1) return null;
  const scopes = (query.get('scope') ?? '').split(' ').filter(Boolean);
  return { app, redirect, scopes, wantsEdit: scopes.includes('boards:write') };
}

/** Added by the sign-in service on the way here, or answered by signing in. */
const DONE = ['sig', 'exp', 'ba_iat', 'ba_param', 'ba_pl', 'prompt', 'max_age'];

/** The question as the app first asked it, to ask it again: with an account now, or because it ran out. */
export function askAgain(query: URLSearchParams): string {
  const again = new URLSearchParams(query);
  for (const name of DONE) again.delete(name);
  return `/api/auth/oauth2/authorize?${again}`;
}

export const scopesFor = (request: AccessRequest, canEdit: boolean) =>
  request.scopes.filter((scope) => canEdit || scope !== 'boards:write').join(' ');
