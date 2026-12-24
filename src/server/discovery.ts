import { oauthProviderAuthServerMetadata } from '@better-auth/oauth-provider';
import { getAuth } from './auth';
import { serverError } from './http';

/**
 * Where AI apps read how to ask for access. The answers are the same for
 * everybody and hold no secrets, so apps that run in a browser may read them too.
 */
const OPEN = { 'Access-Control-Allow-Origin': '*' };

/** Some apps look here, without the path of the sign-in service that the standard puts behind it. */
const SHORT = '/.well-known/oauth-authorization-server';

export async function discover(req: Request): Promise<Response> {
  try {
    const auth = await getAuth();
    const short = new URL(req.url).pathname === SHORT;
    const res = short ? await oauthProviderAuthServerMetadata(auth)(req) : await auth.handler(req);
    const headers = new Headers(res.headers);
    for (const [name, value] of Object.entries(OPEN)) headers.set(name, value);
    return new Response(res.body, { status: res.status, headers });
  } catch (error) {
    return serverError(req, error);
  }
}

export const allowReading = () =>
  new Response(null, { status: 204, headers: { ...OPEN, 'Access-Control-Allow-Methods': 'GET', 'Access-Control-Allow-Headers': '*' } });
