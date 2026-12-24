import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { findPermit, forgetUnusedApps } from '@/server/connections';
import { getDb } from '@/server/db';
import { cleanLabel } from '@/server/names';
import { attempt, user } from '@/server/schema';
import { oauthAccessToken, oauthClient, oauthConsent, oauthRefreshToken } from '@/server/schema-oauth';
import type { AppInfo, Connection } from '@/sync/types';
import { AiApp, CALLBACK, RESOURCE } from './ai-app';
import { freshDatabase, PASSWORD, signUp, SITE, Visitor } from './server-kit';

let cleanUp: () => Promise<void>;
beforeAll(async () => {
  cleanUp = await freshDatabase();
});
afterAll(() => cleanUp());

const idOf = async (person: { email: string }) => {
  const [row] = await (await getDb()).select({ id: user.id }).from(user).where(eq(user.email, person.email));
  return row.id;
};
const listOf = async (person: Visitor) => (await person.call<{ items: Connection[] }>('GET', '/api/connections')).data.items;

describe('finding the way in', () => {
  it('names the boards and the sign-in service at the addresses AI apps look at', async () => {
    const app = new Visitor();
    for (const path of ['/.well-known/oauth-protected-resource/mcp', '/.well-known/oauth-protected-resource']) {
      const { status, data, headers } = await app.call('GET', path);
      expect(status).toBe(200);
      expect(data).toMatchObject({ resource: RESOURCE, authorization_servers: [`${SITE}/api/auth`], scopes_supported: ['boards:read', 'boards:write'] });
      expect(headers.get('access-control-allow-origin')).toBe('*');
    }
    for (const path of ['/.well-known/oauth-authorization-server/api/auth', '/.well-known/oauth-authorization-server', '/api/auth/.well-known/oauth-authorization-server']) {
      const { status, data } = await app.call('GET', path);
      expect(status).toBe(200);
      expect(data).toMatchObject({
        issuer: `${SITE}/api/auth`,
        authorization_endpoint: `${SITE}/api/auth/oauth2/authorize`,
        registration_endpoint: `${SITE}/api/auth/oauth2/register`,
        code_challenge_methods_supported: ['S256'],
        client_id_metadata_document_supported: true,
      });
      expect((data as { token_endpoint_auth_methods_supported: string[] }).token_endpoint_auth_methods_supported).toContain('none');
    }
    expect((await app.raw('GET', '/.well-known/something-else')).status).toBe(404);
  });

  it('keeps the parts of the plugin shut that nothing uses', async () => {
    const person = await signUp('نورة');
    for (const [method, path] of [['GET', '/token'], ['POST', '/oauth2/create-client'], ['GET', '/oauth2/get-consents'], ['POST', '/oauth2/delete-consent']] as const) {
      expect((await person.raw(method, `/api/auth${path}`, method === 'POST' ? {} : undefined)).status).toBe(404);
    }
  });
});

describe('connecting an app', () => {
  it('sends people to sign in first, and to the question afterwards', async () => {
    const app = await AiApp.register();
    const signedOut = await app.ask(new Visitor());
    expect(signedOut.pathname).toBe('/connect/start');
    expect(signedOut.searchParams.get('client_id')).toBe(app.id);
    expect((await app.ask(await signUp('ليلى'))).pathname).toBe('/connect');
  });

  it('gives the app its tokens after a yes, and only those', async () => {
    const person = await signUp('سامي');
    const app = await AiApp.register('  Draw\u202e \n Helper ');
    const page = await app.ask(person);
    const about = await person.call<AppInfo>('GET', `/api/connections/app?app=${app.id}&redirect=${encodeURIComponent(CALLBACK)}`);
    expect(about.data).toEqual({ name: 'Draw Helper', site: 'app.example.com', local: false });

    const back = await app.answer(person, page);
    expect(back.origin + back.pathname).toBe(CALLBACK);
    expect(back.searchParams.get('state')).toBe('xyz');
    const { data } = await app.trade(back);
    expect(data.scope.split(' ').sort()).toEqual(['boards:read', 'boards:write', 'offline_access']);
    expect(JSON.parse(Buffer.from(data.access_token.split('.')[1], 'base64url').toString())).toMatchObject({ aud: RESOURCE, azp: app.id, sub: await idOf(person) });
    expect((await app.refresh(data.refresh_token!)).status).toBe(200);
    expect(await listOf(person)).toMatchObject([{ id: app.id, name: 'Draw Helper', site: 'app.example.com', canEdit: true, usedAt: null }]);
    expect(await listOf(await signUp('غيره'))).toEqual([]);
  });

  it('ends everything when a code is used twice, because somebody else may have it', async () => {
    const person = await signUp('بدر');
    const app = await AiApp.register();
    const back = await app.answer(person, await app.ask(person));
    const { data } = await app.trade(back);
    expect((await app.trade(back)).status).toBeGreaterThanOrEqual(400);
    expect((await app.refresh(data.refresh_token!)).status).toBe(400);
  });

  it('tells the app about a no', async () => {
    const person = await signUp('مها');
    const app = await AiApp.register();
    const back = await app.answer(person, await app.ask(person), false);
    expect(back.origin).toBe('https://app.example.com');
    expect(back.searchParams.get('error')).toBe('access_denied');
    expect(await listOf(person)).toEqual([]);
  });

  it('lets a person allow looking only', async () => {
    const person = await signUp('هند');
    const app = await AiApp.register();
    const { scope } = await app.connect(person, 'boards:read offline_access');
    expect(scope).not.toContain('boards:write');
    expect(await listOf(person)).toMatchObject([{ canEdit: false }]);
    expect(await findPermit(await idOf(person), app.id)).toMatchObject({ canEdit: false });
  });

  it('asks again every time, whatever the app wishes', async () => {
    const person = await signUp('خالد');
    const app = await AiApp.register('Local', 'http://127.0.0.1:4321/callback');
    await app.connect(person);
    for (const more of [{}, { prompt: 'none' }, { prompt: 'login' }]) {
      const page = await app.ask(person, more as Record<string, string>);
      expect(page.pathname).toBe('/connect');
      expect(page.searchParams.get('code')).toBeNull();
    }
    expect(await listOf(person)).toMatchObject([{ site: null, local: true }]);
  });

  it('does not take an answer that was tampered with, or that another site sent', async () => {
    const person = await signUp('ريم');
    const app = await AiApp.register();
    const page = await app.ask(person);
    const other = new URL(page);
    other.searchParams.set('redirect_uri', 'https://evil.example.com/');
    const answer = (query: string, headers?: Record<string, string>) =>
      person.call<{ url?: string }>('POST', '/api/auth/oauth2/consent', { accept: true, oauth_query: query }, headers);
    expect((await answer(other.search.slice(1))).status).toBe(400);
    expect((await answer(page.search.slice(1), { origin: 'https://evil.example.com' })).status).toBe(403);
    expect(await listOf(person)).toEqual([]);
  });

  it('does not send a code to an address the app never named', async () => {
    const person = await signUp('طارق');
    const app = await AiApp.register();
    const page = await app.ask(person, { redirect_uri: 'https://evil.example.com/' });
    expect(page.pathname).toBe('/connect/error');
    expect(page.origin).toBe(SITE);
  });
});

describe('disconnecting', () => {
  it('ends the tokens of one app of one person at once', async () => {
    const [person, neighbour] = [await signUp('سلمى'), await signUp('جار')];
    const [app, kept] = [await AiApp.register('One'), await AiApp.register('Two')];
    const tokens = await app.connect(person);
    await kept.connect(person);
    await app.connect(neighbour);
    const id = await idOf(person);
    expect(await findPermit(id, app.id)).toMatchObject({ app: 'One', canEdit: true });
    expect((await listOf(person)).find((item) => item.id === app.id)?.usedAt).toBeGreaterThan(0);

    expect((await person.call('DELETE', '/api/connections', { id: app.id })).status).toBe(200);
    expect(await findPermit(id, app.id)).toBeNull();
    expect((await app.refresh(tokens.refresh_token!)).data.error).toBe('invalid_grant');
    expect((await listOf(person)).map((item) => item.name)).toEqual(['Two']);
    expect(await listOf(neighbour)).toHaveLength(1);
    // The app may ask again.
    await app.connect(person);
    expect(await listOf(person)).toHaveLength(2);
  });

  it('is only for the person, from this site', async () => {
    const person = await signUp('وليد');
    const app = await AiApp.register();
    await app.connect(person);
    expect((await new Visitor().call('GET', '/api/connections')).status).toBe(401);
    expect((await person.call('DELETE', '/api/connections', { id: app.id }, { origin: 'https://evil.example.com' })).status).toBe(403);
    expect(await listOf(person)).toHaveLength(1);
  });

  it('comes with a recovered or deleted account', async () => {
    const person = await signUp('شهد');
    const app = await AiApp.register();
    await app.connect(person);
    const { code } = (await person.call<{ code: string }>('POST', '/api/recovery', {})).data;
    const used = await new Visitor().call('POST', '/api/recovery/use', { email: person.email, code, password: 'a-new-password' });
    expect(used.status).toBe(200);
    const id = await idOf(person);
    expect(await findPermit(id, app.id)).toBeNull();

    const again = Object.assign(new Visitor(), { email: person.email });
    await again.call('POST', '/api/auth/sign-in/email', { email: person.email, password: 'a-new-password' });
    await app.connect(again);
    expect((await again.call('POST', '/api/auth/delete-user', { password: 'a-new-password' })).status).toBe(200);
    const db = await getDb();
    for (const table of [oauthConsent, oauthRefreshToken, oauthAccessToken]) {
      expect(await db.select().from(table).where(eq(table.userId, id))).toHaveLength(0);
    }
  });

  it('does not come with signing out', async () => {
    const person = await signUp('عمر');
    const app = await AiApp.register();
    const { refresh_token } = await app.connect(person);
    const id = await idOf(person);
    await person.call('POST', '/api/auth/sign-out', {});
    expect((await app.refresh(refresh_token!)).status).toBe(200);
    expect(await findPermit(id, app.id)).not.toBeNull();
    expect((await person.call('POST', '/api/auth/sign-in/email', { email: person.email, password: PASSWORD })).status).toBe(200);
  });
});

describe('a new password', () => {
  const change = (person: Visitor, revokeOtherSessions: boolean) =>
    person.call('POST', '/api/auth/change-password', { currentPassword: PASSWORD, newPassword: 'a-new-password', revokeOtherSessions });

  it('disconnects the apps together with the other devices, if that was asked for', async () => {
    const [person, other] = [await signUp('نجلاء'), await signUp('سامر')];
    const app = await AiApp.register();
    const { refresh_token } = await app.connect(person);
    await app.connect(other);
    expect((await change(person, true)).status).toBe(200);
    expect(await listOf(person)).toHaveLength(0);
    expect((await app.refresh(refresh_token!)).data.error).toBe('invalid_grant');
    expect((await change(other, false)).status).toBe(200);
    expect(await listOf(other)).toHaveLength(1);
  });

  it('does nothing to them when the old one was wrong', async () => {
    const person = await signUp('هالة');
    await (await AiApp.register()).connect(person);
    const res = await person.call('POST', '/api/auth/change-password', { currentPassword: 'wrong-password', newPassword: 'a-new-password', revokeOtherSessions: true });
    expect(res.status).toBe(400);
    expect(await listOf(person)).toHaveLength(1);
  });
});

it('takes no introduction of an app that is longer than a page', async () => {
  const introduce = (length: number) =>
    new Visitor().call<{ error?: string }>('POST', '/api/auth/oauth2/register', {
      client_name: 'Long', redirect_uris: ['https://app.example.com/callback'], token_endpoint_auth_method: 'none', client_uri: `https://app.example.com/${'x'.repeat(length)}`,
    });
  expect((await introduce(100)).status).toBe(201);
  const refused = await introduce(20_000);
  expect([refused.status, refused.data.error]).toEqual([400, 'invalid_client_metadata']);
});

describe('apps that nobody uses', () => {
  it('are forgotten after a while, those that somebody used are not', async () => {
    const person = await signUp('أمل');
    const [unused, connected, left] = [await AiApp.register('unused'), await AiApp.register('connected'), await AiApp.register('left')];
    await connected.connect(person);
    await left.connect(person);
    await findPermit(await idOf(person), left.id);
    await person.call('DELETE', '/api/connections', { id: left.id });
    const db = await getDb();
    const names = async () => (await db.select({ id: oauthClient.clientId }).from(oauthClient)).map(({ id }) => id);
    const later = async (days: number) => {
      await db.delete(attempt);
      await forgetUnusedApps(Date.now() + days * 86_400_000);
      return names();
    };
    expect(await later(1)).toEqual(expect.arrayContaining([unused.id, connected.id, left.id]));
    const kept = await later(3);
    expect(kept).not.toContain(unused.id);
    expect(kept).toEqual(expect.arrayContaining([connected.id, left.id]));
    const longAfter = await later(400);
    expect(longAfter).not.toContain(left.id);
    expect(longAfter).toContain(connected.id);
  });
});

describe('names of apps', () => {
  it('stay on one line and cannot turn the text around them', () => {
    expect(cleanLabel(' a\u202eb\n\u0000c\u2028d ')).toBe('a b c d');
    expect(cleanLabel('م'.repeat(100))).toHaveLength(60);
  });
});
