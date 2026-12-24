import { createHash, randomBytes } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { deleteAccount, newPerson } from './helpers';

/** An AI app asks for the boards of somebody who is not signed in yet. */

const CALLBACK = 'http://127.0.0.1:4999/callback';

test.use({ actionTimeout: 15_000 });

async function register(page: Page, origin: string): Promise<{ id: string; verifier: string; question: string }> {
  const res = await page.request.post('/api/auth/oauth2/register', {
    headers: { origin },
    data: { client_name: 'مساعد التجربة', redirect_uris: [CALLBACK], token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'] },
  });
  expect(res.status()).toBe(201);
  const { client_id: id } = await res.json();
  const verifier = randomBytes(32).toString('base64url');
  const query = new URLSearchParams({
    response_type: 'code', client_id: id, redirect_uri: CALLBACK, scope: 'boards:read boards:write offline_access', state: 'a+b/c=', resource: `${origin}/mcp`,
    code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256',
  });
  return { id, verifier, question: `/api/auth/oauth2/authorize?${query}` };
}

test('an AI app is allowed while signing up, listed in the account and disconnected there', async ({ page, baseURL }) => {
  // The app itself does not run here; its page only says that the answer arrived.
  await page.route(`${CALLBACK}**`, (route) => route.fulfill({ contentType: 'text/html', body: '<h1>back in the app</h1>' }));
  const { id, verifier, question } = await register(page, baseURL!);

  await page.goto(question);
  await page.waitForURL('**/login?**');
  const person = newPerson();
  await page.getByRole('link', { name: 'أنشئ حسابًا' }).click();
  await page.getByLabel('الاسم').fill(person.name);
  await page.getByLabel('البريد الإلكتروني').fill(person.email);
  await page.getByLabel('كلمة المرور', { exact: true }).fill(person.password);
  await page.getByRole('button', { name: 'إنشاء الحساب' }).click();

  await expect(page.getByRole('heading', { name: /السماح لتطبيق «مساعد التجربة»/ })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(person.email)).toBeVisible();
  await expect(page.getByText(/هذا برنامج على جهازك/)).toBeVisible();
  await page.getByRole('switch', { name: /السماح له بالتعديل/ }).click();
  await expect(page.getByText('لا يغيّر شيئًا في لوحاتك')).toBeVisible();
  await page.getByRole('button', { name: 'السماح', exact: true }).click();

  await expect(page.getByRole('heading', { name: 'back in the app' })).toBeVisible();
  const back = new URL(page.url());
  expect(back.searchParams.get('state')).toBe('a+b/c=');
  const res = await page.request.post('/api/auth/oauth2/token', {
    headers: { origin: baseURL! },
    form: { grant_type: 'authorization_code', client_id: id, code: back.searchParams.get('code')!, redirect_uri: CALLBACK, code_verifier: verifier, resource: `${baseURL}/mcp` },
  });
  expect(res.status()).toBe(200);
  expect((await res.json()).scope).toBe('boards:read offline_access');

  await page.goto('/account#apps');
  const row = page.getByRole('listitem').filter({ hasText: 'مساعد التجربة' });
  await expect(row).toContainText('يرى فقط');
  await expect(row).toBeInViewport();
  await row.getByRole('button', { name: /فصل/ }).click();
  await page.getByRole('button', { name: 'فصل التطبيق' }).click();
  await expect(row).toBeHidden();
  await deleteAccount(page);
});

test('a question that is not signed cannot be answered', async ({ page }) => {
  await page.goto('/connect?client_id=somebody&redirect_uri=https%3A%2F%2Fexample.com');
  await expect(page.getByRole('heading', { name: 'لم يكتمل الربط' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'السماح' })).toBeHidden();
});
