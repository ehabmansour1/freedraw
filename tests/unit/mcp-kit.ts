import { Client, StreamableHTTPClientTransport, type CallToolResult } from '@modelcontextprotocol/client';
import type { El } from '@/engine/types';
import { AiApp } from './ai-app';
import { SITE, signUp, Visitor } from './server-kit';

/** An AI app that is connected to an account and calls tools, over the real route handlers. */

export type Era = 'auto' | 'legacy';

export class Assistant {
  private constructor(readonly client: Client, readonly person: Visitor, readonly app: AiApp) {}

  static async connect(person: Visitor, o: { scope?: string; era?: Era; app?: AiApp } = {}): Promise<Assistant> {
    const app = o.app ?? (await AiApp.register('Claude'));
    const { access_token } = await app.connect(person, o.scope);
    return Assistant.with(access_token, person, app, o.era);
  }

  static async with(token: string, person: Visitor, app: AiApp, era: Era = 'auto'): Promise<Assistant> {
    const server = new Visitor();
    const transport = new StreamableHTTPClientTransport(new URL(`${SITE}/mcp`), {
      fetch: async (url, init) => {
        const { method, headers, body } = new Request(url, init);
        const bytes = body ? new Uint8Array(await new Response(body).arrayBuffer()) : undefined;
        return server.raw(method, new URL(url).pathname, bytes, Object.fromEntries(headers));
      },
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
    });
    const client = new Client({ name: 'test', version: '1' }, { versionNegotiation: { mode: era } });
    await client.connect(transport);
    return new Assistant(client, person, app);
  }

  raw = (name: string, args: Record<string, unknown> = {}) =>
    this.client.callTool({ name: `freedraw_${name}`, arguments: args }) as Promise<CallToolResult>;

  /** Everybody sees this until the app has been quiet for a minute. */
  peer = async (board: string) => (await this.person.sync(board, {})).data.peers[0];

  /** Calls a tool that has to work, and returns its data. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- a test reads whatever it expects there
  async call(name: string, args: Record<string, unknown> = {}): Promise<any> {
    const result = await this.raw(name, args);
    if (result.isError) throw new Error(`${name}: ${wordsOf(result)}`);
    return result.structuredContent;
  }

  /** Calls a tool that has to refuse, and returns what it says. */
  async refused(name: string, args: Record<string, unknown> = {}): Promise<string> {
    const result = await this.raw(name, args);
    if (!result.isError) throw new Error(`${name} went through: ${wordsOf(result)}`);
    return wordsOf(result);
  }
}

export const wordsOf = (result: CallToolResult) => result.content.map((c) => (c.type === 'text' ? c.text : `<${c.type}>`)).join('\n');

export async function connected(o?: Parameters<typeof Assistant.connect>[1]): Promise<Assistant> {
  return Assistant.connect(await signUp('Sara'), o);
}

/* ----------------------------------------------------------------- drawing */

export interface Placed {
  id: string;
  ref?: string;
  box: [x: number, y: number, w: number, h: number];
  text?: string;
  copy_of?: string;
}

export async function blank(language: 'ar' | 'en') {
  const ai = await connected();
  const { board } = await ai.call('create_board', { title: 'x', language });
  return { ai, board };
}

/** The board as it is stored, by id. */
export const stored = async (ai: Assistant, board: string) =>
  Object.fromEntries((await ai.person.sync(board, {})).data.elements.filter((el) => !el.deleted).map((el) => [el.id, el])) as Record<string, El>;

export async function draw(ai: Assistant, board: string, items: Record<string, unknown>[]) {
  const answer = await ai.call('draw', { board, items });
  const by = Object.fromEntries((answer.items as Placed[]).flatMap((i) => (i.ref ? [[i.ref, i]] : []))) as Record<string, Placed>;
  return { ...answer, by } as {
    items: Placed[]; by: Record<string, Placed>; overlaps?: string[]; crossings?: string[]; notes?: string[]; total?: number; ids_of_refs?: Record<string, string>;
  };
}

export const inside = ([x, y, w, h]: Placed['box'], [fx, fy, fw, fh]: Placed['box']) => x >= fx && y >= fy && x + w <= fx + fw && y + h <= fy + fh;
