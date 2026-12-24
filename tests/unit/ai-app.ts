import { createHash, randomBytes } from 'node:crypto';
import { SITE, Visitor } from './server-kit';

/** An AI app that asks for access to the boards of a person, step by step like the real ones. */

export const CALLBACK = 'https://app.example.com/callback';
export const RESOURCE = `${SITE}/mcp`;
const ALL = 'boards:read boards:write offline_access';

const form = (fields: Record<string, string>) => new TextEncoder().encode(new URLSearchParams(fields).toString());
const FORM = { 'content-type': 'application/x-www-form-urlencoded' };

export interface Tokens {
  access_token: string;
  refresh_token?: string;
  scope: string;
}

export class AiApp {
  private readonly verifier = randomBytes(32).toString('base64url');
  /** Its own server: without the cookies of anybody. */
  readonly server = new Visitor();

  private constructor(
    readonly id: string,
    readonly redirect: string,
  ) {}

  static async register(name = 'Test App', redirect = CALLBACK): Promise<AiApp> {
    const { status, data } = await new Visitor().call<{ client_id: string }>('POST', '/api/auth/oauth2/register', {
      client_name: name, redirect_uris: [redirect], token_endpoint_auth_method: 'none',
      grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'],
    });
    if (status !== 201) throw new Error(`Registering answered ${status} ${JSON.stringify(data)}`);
    return new AiApp(data.client_id, redirect);
  }

  question(more: Record<string, string> = {}): string {
    const query = new URLSearchParams({
      response_type: 'code', client_id: this.id, redirect_uri: this.redirect, scope: ALL, state: 'xyz', resource: RESOURCE,
      code_challenge: createHash('sha256').update(this.verifier).digest('base64url'), code_challenge_method: 'S256', ...more,
    });
    return `/api/auth/oauth2/authorize?${query}`;
  }

  /** Opens the question in the browser of a person; the page where that leads. */
  async ask(person: Visitor, more?: Record<string, string>): Promise<URL> {
    const res = await person.raw('GET', this.question(more), undefined, { 'sec-fetch-mode': 'navigate', accept: 'text/html' });
    return new URL(res.headers.get('location') ?? '', SITE);
  }

  /** The person answers on our page; the address the browser goes to next. */
  async answer(person: Visitor, page: URL, accept = true, scope?: string): Promise<URL> {
    const { data } = await person.call<{ url: string }>('POST', '/api/auth/oauth2/consent', {
      accept, ...(scope && { scope }), oauth_query: page.search.slice(1),
    });
    return new URL(data.url, SITE);
  }

  async trade(back: URL) {
    return this.token({
      grant_type: 'authorization_code', code: back.searchParams.get('code') ?? '', redirect_uri: this.redirect, code_verifier: this.verifier,
    });
  }

  refresh = (refresh_token: string) => this.token({ grant_type: 'refresh_token', refresh_token });

  private token(fields: Record<string, string>) {
    const body = form({ client_id: this.id, resource: RESOURCE, ...fields });
    return this.server.call<Tokens & { error?: string }>('POST', '/api/auth/oauth2/token', body, FORM);
  }

  /** All of it: the person says yes and the app gets its tokens. */
  async connect(person: Visitor, scope?: string): Promise<Tokens> {
    const back = await this.answer(person, await this.ask(person), true, scope);
    const { status, data } = await this.trade(back);
    if (status !== 200) throw new Error(`The token endpoint answered ${status} ${JSON.stringify(data)}`);
    return data;
  }
}
