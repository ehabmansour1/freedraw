import { createHash, randomBytes } from 'node:crypto';
import type { Page } from '@playwright/test';

/** An AI app for the browser tests. It is allowed by whoever is signed in on `page`, and calls the tools like a real one. */

const CALLBACK = 'http://127.0.0.1:4999/callback';

export interface Answer {
  isError?: boolean;
  content: { type: string; text?: string; data?: string }[];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- a test reads whatever it expects there
  structuredContent: any;
  _meta?: Record<string, unknown>;
}

export class Helper {
  private count = 0;
  private constructor(private readonly origin: string, private readonly token: string) {}

  static async connect(page: Page, origin: string, name = 'مساعد التجربة'): Promise<Helper> {
    const headers = { origin };
    const registered = await page.request.post('/api/auth/oauth2/register', {
      headers,
      data: { client_name: name, redirect_uris: [CALLBACK], token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'] },
    });
    // With a signed-in browser this is refused on purpose, so the app introduces itself without one.
    const { client_id: id } = registered.ok() ? await registered.json() : await (await fetch(`${origin}/api/auth/oauth2/register`, {
      method: 'POST', headers: { ...headers, 'content-type': 'application/json' },
      body: JSON.stringify({ client_name: name, redirect_uris: [CALLBACK], token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'] }),
    })).json();
    const verifier = randomBytes(32).toString('base64url');
    const query = new URLSearchParams({
      response_type: 'code', client_id: id, redirect_uri: CALLBACK, scope: 'boards:read boards:write', state: 'x', resource: `${origin}/mcp`,
      code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256',
    });
    const asked = await page.request.get(`/api/auth/oauth2/authorize?${query}`, { maxRedirects: 0, headers: { 'sec-fetch-mode': 'navigate', accept: 'text/html' } });
    const question = new URL(asked.headers().location, origin);
    const answered = await page.request.post('/api/auth/oauth2/consent', { headers, data: { accept: true, oauth_query: question.search.slice(1) } });
    const code = new URL((await answered.json()).url).searchParams.get('code')!;
    const res = await fetch(`${origin}/api/auth/oauth2/token`, {
      method: 'POST',
      body: new URLSearchParams({ grant_type: 'authorization_code', client_id: id, code, redirect_uri: CALLBACK, code_verifier: verifier, resource: `${origin}/mcp` }),
    });
    const { access_token } = await res.json();
    if (!access_token) throw new Error('The app got no token');
    return new Helper(origin, access_token);
  }

  private async ask(method: string, params: Record<string, unknown>) {
    const res = await fetch(`${this.origin}/mcp`, {
      method: 'POST',
      headers: { authorization: `Bearer ${this.token}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-protocol-version': '2025-06-18' },
      body: JSON.stringify({ jsonrpc: '2.0', id: ++this.count, method, params }),
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`${method} answered ${res.status} ${text.slice(0, 300)}`);
    // The answer may come as an event stream with one event.
    return JSON.parse(/^data: (.*)$/m.exec(text)?.[1] ?? text);
  }

  async raw(name: string, args: Record<string, unknown> = {}): Promise<Answer> {
    const { result, error } = await this.ask('tools/call', { name: `freedraw_${name}`, arguments: args });
    if (error || result.isError) throw new Error(`${name}: ${JSON.stringify(error ?? result.content).slice(0, 500)}`);
    return result;
  }

  call = async (name: string, args: Record<string, unknown> = {}) => (await this.raw(name, args)).structuredContent;

  page = async (uri: string): Promise<string> => (await this.ask('resources/read', { uri })).result.contents[0].text;
}
