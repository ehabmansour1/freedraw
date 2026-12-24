import { requireMcpAuth } from '@better-auth/mcp';
import { createMcpHandler, originValidationResponse } from '@modelcontextprotocol/server';
import { waitUntil } from '@vercel/functions';
import { getAuth } from '../auth';
import { findPermit, READ, SCOPES, WRITE } from '../connections';
import { mcpUrl, siteUrl } from '../env';
import { describeError } from '../log';
import { buildServer } from './server';
import { startWork } from './work';

/**
 * The door for AI apps. They bring a token that a person gave them on /connect;
 * the cookies of a browser count for nothing here, so no website can use it in
 * somebody's name. Whether the app is still connected is looked up every time,
 * because a token stays good for up to an hour.
 */

const disconnected = () =>
  Response.json(
    { jsonrpc: '2.0', id: null, error: { code: -32001, message: 'This app was disconnected from the account. Connect it again.' } },
    {
      status: 401,
      headers: {
        'WWW-Authenticate': `Bearer error="invalid_token", scope="${SCOPES.join(' ')}", resource_metadata="${siteUrl()}/.well-known/oauth-protected-resource/mcp"`,
      },
    },
  );

async function serve(req: Request, { sub, azp, iat, scope }: Record<string, unknown>): Promise<Response> {
  const permit = typeof sub === 'string' && typeof azp === 'string' ? await findPermit(sub, azp) : null;
  // A token from before the app was disconnected does not work again when it is connected once more. Tokens count in seconds.
  if (!permit || typeof iat !== 'number' || iat < Math.floor(permit.since / 1000)) return disconnected();
  const canEdit = permit.canEdit && String(scope ?? '').split(' ').includes(WRITE);
  const work = startWork({ ...permit, canEdit }, (job) => waitUntil(job()));
  const handler = createMcpHandler(() => buildServer(work), {
    // Nothing is ever announced, so there is no reason to keep a connection open.
    maxSubscriptions: 0,
    onerror: (error) => console.error(`[mcp] ${describeError(error)}`),
  });
  return handler.fetch(req);
}

export async function mcp(req: Request): Promise<Response> {
  const foreign = originValidationResponse(req, [new URL(siteUrl()).hostname, 'localhost', '127.0.0.1']);
  if (foreign) return foreign;
  try {
    const gate = requireMcpAuth(await getAuth(), serve, { resource: mcpUrl(), requiredScopes: [READ], challengeScopes: [...SCOPES] });
    return await gate(req);
  } catch (error) {
    console.error(`[mcp] ${describeError(error)}`);
    return Response.json({ jsonrpc: '2.0', id: null, error: { code: -32603, message: 'Something went wrong. Try again in a moment.' } }, { status: 500 });
  }
}
