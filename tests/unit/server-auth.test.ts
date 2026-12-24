import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { clearTries, EVERYWHERE, RECOVER_ACCOUNT, SIGN_IN, tryAccount } from '@/server/attempts';
import { getDb } from '@/server/db';
import { databaseConfig, trustedOrigins } from '@/server/env';
import { displayName, nameFromEmail } from '@/server/names';
import { drawing, element, file, passkey, session, thumb, user, version } from '@/server/schema';
import { freshDatabase, PASSWORD, shape, signUp, uniqueId, Visitor } from './server-kit';

const WEBP = new Uint8Array([...'RIFF....WEBPVP8 '].map((c) => c.charCodeAt(0)));

let cleanUp: () => Promise<void>;
beforeAll(async () => {
  cleanUp = await freshDatabase();
});
afterAll(() => cleanUp());
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('accounts', () => {
  it('signs up without a name and is signed in at once', async () => {
    const email = `noura.saleh+work.${uniqueId()}@example.com`;
    const visitor = await signUp('', email);
    const { data } = await visitor.call<{ user: { name: string; email: string } }>('GET', '/api/auth/get-session');
    expect(data.user).toMatchObject({ name: 'noura saleh', email });
    expect((await visitor.call('GET', '/api/drawings')).status).toBe(200);
  });

  it('signs in with the right password only', async () => {
    const { email } = await signUp('ليلى');
    const again = new Visitor();
    expect((await again.call('POST', '/api/auth/sign-in/email', { email, password: 'wrong-password' })).status).toBe(401);
    expect((await again.call('GET', '/api/drawings')).status).toBe(401);
    expect((await again.call('POST', '/api/auth/sign-in/email', { email, password: PASSWORD })).status).toBe(200);
    expect((await again.call('GET', '/api/drawings')).status).toBe(200);
  });

  it('refuses short passwords, taken addresses and other sites', async () => {
    const { email } = await signUp('سامي');
    const body = { name: 'x', email: `${uniqueId()}@example.com`, password: PASSWORD };
    const visitor = new Visitor();
    expect((await visitor.call('POST', '/api/auth/sign-up/email', { ...body, password: '1234567' })).status).toBe(400);
    expect((await visitor.call('POST', '/api/auth/sign-up/email', { ...body, email })).status).toBe(422);
    const foreign = await signUp('زائر');
    const res = await foreign.call('POST', '/api/auth/sign-out', {}, { origin: 'https://evil.vercel.app' });
    expect(res.status).toBe(403);
  });

  it('keeps names short and never empty', async () => {
    const visitor = await signUp('رنا');
    const name = async () =>
      (await visitor.call<{ user: { name: string; image: unknown } }>('GET', '/api/auth/get-session?disableCookieCache=true')).data.user;
    const picture = `data:image/png;base64,${'A'.repeat(9_000)}`;
    await visitor.call('POST', '/api/auth/update-user', { name: `  ${'ر'.repeat(200)}`, image: picture });
    expect(await name()).toMatchObject({ name: 'ر'.repeat(80), image: null });
    await visitor.call('POST', '/api/auth/update-user', { name: '   ' });
    expect((await name()).name).toBe('ر'.repeat(80));
  });

  it('does not let a revoked session change the sharing of a board', async () => {
    const visitor = await signUp('علي');
    const id = await visitor.board();
    const lost = new Visitor();
    await lost.call('POST', '/api/auth/sign-in/email', { email: visitor.email, password: PASSWORD });
    expect((await lost.call('GET', `/api/drawings/${id}`)).status).toBe(200);
    expect((await visitor.call('POST', '/api/auth/revoke-other-sessions', {})).status).toBe(200);
    expect((await lost.call('POST', `/api/drawings/${id}/share`, { mode: 'edit' })).status).toBe(401);
    expect((await visitor.call('POST', `/api/drawings/${id}/share`, { mode: 'edit' })).status).toBe(200);
  });

  it('does not let a revoked session rename, trash or delete a board', async () => {
    const visitor = await signUp('سارة');
    const id = await visitor.board();
    await visitor.call('PATCH', `/api/drawings/${id}`, { trashed: true });
    const lost = new Visitor();
    await lost.call('POST', '/api/auth/sign-in/email', { email: visitor.email, password: PASSWORD });
    await visitor.call('POST', '/api/auth/revoke-other-sessions', {});
    const path = `/api/drawings/${id}`;
    for (const [method, body] of [['PATCH', { title: 'x' }], ['PATCH', { trashed: false }], ['DELETE', undefined]] as const) {
      expect((await lost.call(method, path, body)).status).toBe(401);
    }
    expect((await visitor.call('GET', path)).data).toMatchObject({ item: { title: 'لوحة' } });
    expect((await visitor.call('DELETE', path)).status).toBe(200);
  });

  it('keeps the session for 60 days', async () => {
    const { email } = await signUp('مها');
    const db = await getDb();
    const [row] = await db.select().from(session).innerJoin(user, eq(user.id, session.userId)).where(eq(user.email, email));
    const days = (row.session.expiresAt.getTime() - row.session.createdAt.getTime()) / 86_400_000;
    expect(days).toBeCloseTo(60, 2);
  });
});

describe('guessing', () => {
  const from = (address: string) => ({ 'x-forwarded-for': address });
  const signIn = (email: string, password: string, address: string) =>
    new Visitor().call<{ code?: string }>('POST', '/api/auth/sign-in/email', { email, password }, from(address));
  const recover = (email: string, code: string, address: string) =>
    new Visitor().call<{ code?: string }>('POST', '/api/recovery/use', { email, code, password: 'a-new-password' }, from(address));

  it('locks out the stranger who guesses, not the owner of the account', async () => {
    const owner = await signUp('شهد');
    const { code } = (await owner.call<{ code: string }>('POST', '/api/recovery', {})).data;
    for (let i = 0; i < SIGN_IN.max; i++) expect((await signIn(owner.email, 'wrong-guess', '203.0.113.5')).status).toBe(401);
    // Refused tries are not counted for everybody else.
    for (let i = 0; i < 5; i++) expect((await signIn(owner.email, 'wrong-guess', '203.0.113.5')).status).toBe(429);
    expect((await signIn(` ${owner.email.toUpperCase()}`, PASSWORD, '203.0.113.5')).status).not.toBe(200);
    expect((await signIn(owner.email, PASSWORD, '198.51.100.7')).status).toBe(200);

    for (let i = 0; i < RECOVER_ACCOUNT.max; i++) expect((await recover(owner.email, 'WRONG', '203.0.113.5')).status).toBe(400);
    expect((await recover(`  ${owner.email} `, 'WRONG', '203.0.113.5')).status).toBe(429);
    expect((await recover(owner.email, code, '198.51.100.7')).status).toBe(200);
  });

  it('is stopped for one account from all addresses together, until the right person comes in', async () => {
    // One address alone cannot use up what all of them have together.
    const calm = `${uniqueId()}@example.com`;
    for (let i = 0; i < EVERYWHERE + 10; i++) await tryAccount(SIGN_IN, calm, '203.0.113.5');
    expect(await tryAccount(SIGN_IN, calm, '198.51.100.7')).toBe(0);

    const email = `${uniqueId()}@example.com`;
    const addresses = Array.from({ length: EVERYWHERE / SIGN_IN.max }, (_, i) => `192.0.2.${i}`);
    for (const address of addresses) {
      for (let i = 0; i < SIGN_IN.max; i++) expect(await tryAccount(SIGN_IN, email, address)).toBe(0);
    }
    expect(await tryAccount(SIGN_IN, email, '198.51.100.7')).toBeGreaterThan(800);
    expect(await tryAccount(SIGN_IN, `${uniqueId()}@example.com`, '198.51.100.7')).toBe(0);
    await clearTries(SIGN_IN, email, '198.51.100.7');
    expect(await tryAccount(SIGN_IN, email, '198.51.100.7')).toBe(0);
    // Whoever guessed from the other addresses still has to wait.
    expect(await tryAccount(SIGN_IN, email, addresses[0])).toBeGreaterThan(800);
  });
});

describe('deleting an account', () => {
  it('needs the password or a fresh session, and removes everything the account owned', async () => {
    const visitor = await signUp('هدى');
    const other = await signUp('باقية');
    const kept = await other.board();
    const id = await visitor.board();
    await visitor.sync(id, { elements: [shape('a')] });
    await visitor.call('POST', `/api/drawings/${id}/versions`, { name: 'أولى' });
    await visitor.call('PUT', `/api/drawings/${id}/files/pic`, WEBP);
    await visitor.call('PUT', `/api/drawings/${id}/thumb`, WEBP);
    const db = await getDb();
    const [{ id: userId }] = await db.select({ id: user.id }).from(user).where(eq(user.email, visitor.email));
    await db.insert(passkey).values({
      id: 'pk', userId, publicKey: 'k', credentialID: 'c', counter: 0, deviceType: 'singleDevice', backedUp: false,
    });

    const wrong = await visitor.call('POST', '/api/auth/delete-user', { password: 'not-the-password' });
    expect(wrong.status).toBe(400);
    const second = new Visitor();
    await second.call('POST', '/api/auth/sign-in/email', { email: visitor.email, password: PASSWORD });
    expect((await visitor.call('POST', '/api/auth/delete-user', { password: PASSWORD })).status).toBe(200);

    for (const table of [element, file, thumb, version]) {
      expect(await db.select().from(table).where(eq(table.drawingId, id))).toHaveLength(0);
    }
    expect(await db.select().from(drawing).where(eq(drawing.id, id))).toHaveLength(0);
    expect(await db.select().from(passkey)).toHaveLength(0);
    expect(await db.select().from(user).where(eq(user.id, userId))).toHaveLength(0);
    expect((await other.call('GET', `/api/drawings/${kept}`)).status).toBe(200);

    // The other browser still holds a cached session, but there is no account behind it.
    const create = await second.call('POST', '/api/drawings', { id: uniqueId(), title: '', settings: { baseLang: 'ar', paper: 'dots', statusNames: {} } });
    expect(create.status).toBe(401);
  });
});

describe('when the database fails', () => {
  it('answers 500 and logs neither addresses nor values', async () => {
    const { email } = await signUp('أمل');
    const visitor = new Visitor();
    const lines: string[] = [];
    const spy = vi.spyOn(console, 'error').mockImplementation((...args) => void lines.push(args.map(String).join(' ')));
    const { $client: client } = await getDb();
    const { execute, batch } = client;
    client.execute = client.batch = async () => {
      throw new Error('connection lost');
    };
    const answers = [
      await visitor.call('POST', '/api/auth/sign-in/email', { email, password: PASSWORD }),
      await new Visitor('A'.repeat(24)).call('GET', '/api/drawings/some-board'),
      await visitor.call('GET', `/api/share/${'S'.repeat(24)}`),
    ];
    Object.assign(client, { execute, batch });
    spy.mockRestore();
    expect(answers.map((a) => [a.status, a.data])).toEqual(Array(3).fill([500, { error: 'server' }]));
    expect(lines.join('\n')).toContain('connection lost');
    expect(lines.join('\n')).not.toMatch(/@example\.com|params|SSSS/);
  });
});

// The tests below load fresh modules with other settings, so they come last.
describe('optional sign-in features', () => {
  it('reports only what is set up', async () => {
    const read = async () => (await new Visitor().call('GET', '/api/config')).data;
    expect(await read()).toEqual({ google: false, reset: false });
    vi.stubEnv('GOOGLE_CLIENT_ID', 'id');
    vi.stubEnv('RESEND_API_KEY', 'key');
    expect(await read()).toEqual({ google: false, reset: false });
    vi.stubEnv('GOOGLE_CLIENT_SECRET', 'secret');
    vi.stubEnv('MAIL_FROM', 'freedraw <hello@example.com>');
    expect(await read()).toEqual({ google: true, reset: true });
  });

  it('resets a password through a mailed link, and signs out every device', async () => {
    const { email, ...old } = await signUp('ريم');
    vi.stubEnv('RESEND_API_KEY', 'key');
    vi.stubEnv('MAIL_FROM', 'freedraw <hello@example.com>');
    const sent: { to: string[]; html: string; text: string }[] = [];
    const { fetch } = globalThis;
    vi.stubGlobal('fetch', async (url: string | Request, init: RequestInit) => {
      if (url !== 'https://api.resend.com/emails') return fetch(url, init);
      sent.push(JSON.parse(String(init.body)));
      return new Response('{}');
    });
    vi.resetModules();
    const fresh = await import('./server-kit');
    const visitor = new fresh.Visitor();
    const asked = await visitor.call('POST', '/api/auth/request-password-reset', { email, redirectTo: '/login' });
    expect(asked.status).toBe(200);
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0].to).toEqual([email]);
    expect(sent[0].html).toContain('dir="rtl"');
    const token = /reset-password\/([^?\s]+)/.exec(sent[0].text)?.[1];
    const reset = await visitor.call('POST', '/api/auth/reset-password', { token, newPassword: 'another-password' });
    expect(reset.status).toBe(200);
    expect((await visitor.call('POST', '/api/auth/sign-in/email', { email, password: PASSWORD })).status).toBe(401);
    expect((await visitor.call('POST', '/api/auth/sign-in/email', { email, password: 'another-password' })).status).toBe(200);
    const db = await getDb();
    const rows = await db.select().from(session).innerJoin(user, eq(user.id, session.userId)).where(eq(user.email, email));
    expect(rows).toHaveLength(1);
    expect(old.cookies.size).toBeGreaterThan(0);
    await (await import('@/server/db')).closeDb();
  });
});

describe('production', () => {
  it('fails loudly without a database or a secret, and trusts exact addresses only', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('FREEDRAW_DB', '');
    expect(() => databaseConfig()).toThrow(/TURSO_DATABASE_URL/);
    vi.stubEnv('TURSO_DATABASE_URL', 'libsql://example.turso.io');
    vi.stubEnv('TURSO_AUTH_TOKEN', 'token');
    expect(databaseConfig()).toEqual({ url: 'libsql://example.turso.io', authToken: 'token' });
    vi.stubEnv('VERCEL_PROJECT_PRODUCTION_URL', 'draw.example.com');
    vi.stubEnv('VERCEL_URL', 'draw-abc123.vercel.app');
    vi.stubEnv('VERCEL_BRANCH_URL', 'draw-git-main.vercel.app');
    expect(trustedOrigins()).toEqual([
      'https://draw.example.com', 'https://draw-git-main.vercel.app', 'https://draw-abc123.vercel.app',
    ]);
    const { authSecret } = await import('@/server/env');
    expect(() => authSecret()).toThrow(/BETTER_AUTH_SECRET/);
  });

  it('lets a classroom behind one address sign in, but not a robot', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('BETTER_AUTH_URL', 'http://localhost:3100');
    vi.stubEnv('BETTER_AUTH_SECRET', 'k3J9v2Lq8Xw5Tn7Rb4Yc6Hd1Gf0Ms3Pz');
    vi.resetModules();
    const fresh = await import('./server-kit');
    const visitor = new fresh.Visitor();
    const guess = (i: number) =>
      visitor.call('POST', '/api/auth/sign-in/email', { email: `pupil${i}@example.com`, password: 'guess-guess' }, { 'x-forwarded-for': '203.0.113.9' });
    const answers: number[] = [];
    for (let i = 0; i < 31; i++) answers.push((await guess(i)).status);
    expect(answers.slice(0, 30)).toEqual(Array(30).fill(401));
    expect(answers[30]).toBe(429);
    await (await import('@/server/db')).closeDb();
  });
});

it('never shows an address as a name', () => {
  expect(nameFromEmail('omar_khaled+x@example.com')).toBe('omar khaled');
  expect(nameFromEmail('+@example.com')).toBe('ضيف');
  // Phone numbers and dates of birth, however they are written.
  for (const local of ['0551234567', '966-55-123-4567', 'huda.0551234567', 'sara_1999.12.05']) {
    expect(nameFromEmail(`${local}@example.com`)).toBe('ضيف');
  }
  expect(nameFromEmail('huda.salem.1999@example.com')).toBe('huda salem 1999');
  expect(displayName('omar.khaled@example.com')).toBe('omar khaled');
  expect(displayName('عمر')).toBe('عمر');
});
