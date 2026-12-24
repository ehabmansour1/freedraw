import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { RECOVER_ACCOUNT, SIGN_IN, takeAttempt } from '@/server/attempts';
import { getDb } from '@/server/db';
import { makeCode, readCode, type RecoveryState } from '@/server/recovery';
import { account, attempt, recovery, session, user } from '@/server/schema';
import { freshDatabase, PASSWORD, signUp, uniqueId, Visitor } from './server-kit';

let cleanUp: () => Promise<void>;
beforeAll(async () => {
  cleanUp = await freshDatabase();
});
afterAll(() => cleanUp());

interface Reply {
  code?: string;
  error?: string;
  wait?: number;
}

const NEW = 'a-brand-new-password';
const signIn = (visitor: Visitor, email: string, password: string) =>
  visitor.call<{ code?: string }>('POST', '/api/auth/sign-in/email', { email, password });
const recover = (body: { email: string; code: string; password?: string }, from = uniqueId()) =>
  // Every test comes from its own address, so the limit per address stays out of the way.
  new Visitor().call<Reply>('POST', '/api/recovery/use', { password: NEW, ...body }, { 'x-forwarded-for': addressOf(from) });
const addressOf = (name: string) => `203.0.${[...name].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 200, 7)}.${[...name].reduce((n, c) => (n * 17 + c.charCodeAt(0)) % 250, 3)}`;
const makeOne = async (visitor: Visitor) => (await visitor.call<Reply>('POST', '/api/recovery', {})).data.code!;
const userId = async (email: string) => {
  const db = await getDb();
  return (await db.select({ id: user.id }).from(user).where(eq(user.email, email)))[0].id;
};

describe('the code', () => {
  it('has five groups of four letters that cannot be misread', () => {
    const codes = Array.from({ length: 200 }, makeCode);
    for (const code of codes) expect(code).toMatch(/^([A-HJKMNP-TV-Z2-9]{4}-){4}[A-HJKMNP-TV-Z2-9]{4}$/);
    expect(new Set(codes).size).toBe(200);
  });

  it('is read the way people type it', () => {
    expect(readCode(' ab2c d3ef-٤ghj ۵kmn')).toBe('AB2CD3EF4GHJ5KMN');
  });
});

describe('making a code', () => {
  it('needs an account, stores only a hash and reports the state', async () => {
    expect((await new Visitor().call('POST', '/api/recovery', {})).status).toBe(401);
    expect((await new Visitor().call('GET', '/api/recovery')).status).toBe(401);
    const visitor = await signUp('دانة');
    expect((await visitor.call<RecoveryState>('GET', '/api/recovery')).data).toEqual({ createdAt: null, passkeys: 0 });
    const code = await makeOne(visitor);
    const { data } = await visitor.call<RecoveryState>('GET', '/api/recovery');
    expect(data.createdAt).toBeGreaterThan(Date.now() - 10_000);
    const db = await getDb();
    const [row] = await db.select().from(recovery).where(eq(recovery.userId, await userId(visitor.email)));
    expect(row.hash).not.toContain(readCode(code).slice(0, 4));
  });

  it('asks an old session to sign in again', async () => {
    const visitor = await signUp('فهد');
    const db = await getDb();
    await db.update(session).set({ createdAt: new Date(Date.now() - 25 * 3_600_000) }).where(eq(session.userId, await userId(visitor.email)));
    const { status, data } = await visitor.call<Reply>('POST', '/api/recovery', {});
    expect([status, data.error]).toEqual([403, 'not_fresh']);
  });

  it('replaces the earlier code', async () => {
    const visitor = await signUp('جود');
    const first = await makeOne(visitor);
    const second = await makeOne(visitor);
    expect((await recover({ email: visitor.email, code: first })).status).toBe(400);
    expect((await recover({ email: visitor.email, code: second })).status).toBe(200);
  });
});

describe('using a code', () => {
  it('sets the password, signs out every device and hands out the next code', async () => {
    const visitor = await signUp('سلمى');
    const code = await makeOne(visitor);
    const typed = ` ${code.toLowerCase().replaceAll('-', ' ')} `;
    const { status, data } = await recover({ email: visitor.email.toUpperCase(), code: typed });
    expect(status).toBe(200);
    expect(data.code).not.toBe(code);
    const db = await getDb();
    expect(await db.select().from(session).where(eq(session.userId, await userId(visitor.email)))).toHaveLength(0);
    expect((await signIn(new Visitor(), visitor.email, PASSWORD)).status).toBe(401);
    expect((await signIn(new Visitor(), visitor.email, NEW)).status).toBe(200);
    expect((await recover({ email: visitor.email, code })).status).toBe(400);
    expect((await recover({ email: visitor.email, code: data.code!, password: 'yet-another-one' })).status).toBe(200);
  });

  it('works once, even for two requests at the same moment', async () => {
    const visitor = await signUp('ماجد');
    const code = await makeOne(visitor);
    const answers = await Promise.all([
      recover({ email: visitor.email, code, password: 'first-password' }),
      recover({ email: visitor.email, code, password: 'second-password' }),
    ]);
    expect(answers.map((a) => a.status).sort()).toEqual([200, 400]);
    const winner = answers[0].status === 200 ? 'first-password' : 'second-password';
    expect((await signIn(new Visitor(), visitor.email, winner)).status).toBe(200);
  });

  it('gives the same answer for a wrong code, an account without one and an unknown address', async () => {
    const visitor = await signUp('وليد');
    await makeOne(visitor);
    const bare = await signUp('هند');
    const code = makeCode();
    const answers = await Promise.all([visitor.email, bare.email, 'nobody@example.com'].map((email) => recover({ email, code })));
    expect(answers.map((a) => [a.status, a.data])).toEqual(Array(3).fill([400, { error: 'wrong_code' }]));
  });

  it('gives a first password to an account that had none', async () => {
    const visitor = await signUp('لمى');
    const code = await makeOne(visitor);
    const db = await getDb();
    await db.delete(account).where(eq(account.userId, await userId(visitor.email)));
    expect((await recover({ email: visitor.email, code })).status).toBe(200);
    expect((await signIn(new Visitor(), visitor.email, NEW)).status).toBe(200);
  });

  it('refuses short passwords and requests from other sites', async () => {
    expect((await recover({ email: 'a@example.com', code: 'x', password: '1234567' })).status).toBe(400);
    const res = await new Visitor().call('POST', '/api/recovery/use', {}, { origin: 'https://evil.example' });
    expect(res.status).toBe(403);
  });
});

describe('limits', () => {
  it('stops guessing one account after five tries from one address', async () => {
    const { email } = await signUp('راشد');
    for (let i = 0; i < RECOVER_ACCOUNT.max; i++) expect((await recover({ email, code: 'WRONG' }, 'stranger')).status).toBe(400);
    const { status, data } = await recover({ email, code: 'WRONG' }, 'stranger');
    expect(status).toBe(429);
    expect(data.wait).toBeGreaterThan(800);
  });

  it('stops password guessing per account and says how long to wait', async () => {
    const { email } = await signUp('عبير');
    for (let i = 0; i < SIGN_IN.max; i++) expect((await signIn(new Visitor(), email, 'wrong-guess')).status).toBe(401);
    const { status, data, headers } = await signIn(new Visitor(), email.toUpperCase(), PASSWORD);
    expect([status, data.code]).toEqual([429, 'TOO_MANY_ATTEMPTS']);
    expect(Number(headers.get('x-retry-after'))).toBeGreaterThan(800);
  });

  it('forgets the failures once the password is right', async () => {
    const { email } = await signUp('طلال');
    for (let round = 0; round < 3; round++) {
      for (let i = 0; i < 6; i++) await signIn(new Visitor(), email, 'wrong-guess');
      expect((await signIn(new Visitor(), email, PASSWORD)).status).toBe(200);
    }
  });

  it('starts over when the window ends, and keeps no addresses', async () => {
    const who = 'someone@example.com';
    const start = Date.now();
    for (let i = 0; i < 7; i++) await takeAttempt(RECOVER_ACCOUNT, who, start);
    expect(await takeAttempt(RECOVER_ACCOUNT, who, start + 60_000)).toBe(840);
    expect(await takeAttempt(RECOVER_ACCOUNT, who, start + RECOVER_ACCOUNT.window)).toBe(0);
    const db = await getDb();
    expect(JSON.stringify(await db.select().from(attempt))).not.toContain('someone');
  });
});
