import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { El, Scene } from '@/engine/types';
import { Assistant, connected } from './mcp-kit';
import { freshDatabase, shape, signUp, SITE, Visitor } from './server-kit';

/** Work that goes on after the answer has been sent. */
const jobs: Promise<unknown>[] = [];
vi.mock('@vercel/functions', () => ({ waitUntil: (job: Promise<unknown>) => void jobs.push(job) }));

let cleanUp: () => Promise<void>;
beforeAll(async () => {
  cleanUp = await freshDatabase();
});
afterAll(async () => {
  await Promise.all(jobs);
  await cleanUp();
});

const elementsOf = async (person: Visitor, id: string): Promise<El[]> => (await person.sync(id, {})).data.elements.filter((el) => !el.deleted);

describe('the door', () => {
  const ask = (headers: Record<string, string>, method = 'POST') =>
    new Visitor().raw(method, '/mcp', method === 'POST' ? { jsonrpc: '2.0', id: 1, method: 'tools/list' } : undefined, {
      accept: 'application/json, text/event-stream', ...headers,
    });

  it('tells an app without a token where to ask for one', async () => {
    for (const method of ['POST', 'GET', 'DELETE']) {
      const res = await ask({}, method);
      expect(res.status).toBe(401);
      const challenge = res.headers.get('www-authenticate')!;
      expect(challenge).toContain(`resource_metadata="${SITE}/.well-known/oauth-protected-resource/mcp"`);
      expect(challenge).toContain('boards:write');
    }
    expect((await ask({ authorization: 'Bearer abc.def.ghi' })).status).toBe(401);
  });

  it('does not take the cookies of a browser for a token', async () => {
    const person = await signUp('Omar');
    const res = await person.raw('POST', '/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/list' }, { accept: 'application/json, text/event-stream' });
    expect(res.status).toBe(401);
  });

  it('refuses other websites', async () => {
    expect((await ask({ origin: 'https://evil.example' })).status).toBe(403);
  });

  it('closes the moment the app is disconnected', async () => {
    const ai = await connected();
    await ai.call('list_boards');
    await ai.person.raw('DELETE', '/api/connections', { id: ai.app.id });
    await expect(ai.raw('list_boards')).rejects.toThrow();
  });

  it('stays closed for tokens from before the app was disconnected, also when it is connected again', async () => {
    const ai = await connected();
    await ai.person.raw('DELETE', '/api/connections', { id: ai.app.id });
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 5_000 });
    try {
      const again = await Assistant.connect(ai.person, { app: ai.app });
      await again.call('list_boards');
      await expect(ai.raw('list_boards')).rejects.toThrow();
    } finally {
      vi.useRealTimers();
    }
  });

  it('gives a token no more than it was made for, whatever the person allows later', async () => {
    const looking = await connected({ scope: 'boards:read offline_access' });
    const writing = await Assistant.connect(looking.person, { app: looking.app });
    expect((await writing.client.listTools()).tools.length).toBeGreaterThan(20);
    const names = await looking.client.listTools().then(({ tools }) => tools.map((t) => t.name), () => []);
    expect(names).not.toContain('freedraw_draw');
  });

  it.each(['auto', 'legacy'] as const)('speaks with new and old apps (%s)', async (era) => {
    const ai = await connected({ era });
    expect(ai.client.getProtocolEra()).toBe(era === 'auto' ? 'modern' : 'legacy');
    const { board } = await ai.call('create_board', { title: 'خطة' });
    expect((await ai.call('list_boards')).boards).toMatchObject([{ id: board, title: 'خطة', link: `${SITE}/d/${board}` }]);
  });
});

describe('the tools', () => {
  it('are described the way apps need them', async () => {
    const ai = await connected();
    const { tools } = await ai.client.listTools();
    for (const tool of tools) {
      expect(tool.name).toMatch(/^freedraw_[a-z_]{3,30}$/);
      expect(tool.title).toBeTruthy();
      expect(tool.annotations).toMatchObject({ readOnlyHint: expect.any(Boolean), destructiveHint: expect.any(Boolean), openWorldHint: expect.any(Boolean) });
      expect(tool.inputSchema).toMatchObject({ type: 'object', additionalProperties: false });
      expect(Object.keys(tool.inputSchema)).not.toContain('anyOf');
      expect(tool.outputSchema?.type).toBe('object');
    }
    // All of it is read by the app before the first question of the person.
    const length = JSON.stringify(tools.map((tool) => ({ ...tool, outputSchema: undefined }))).length;
    expect(length).toBeLessThan(48_000);
    expect(ai.client.getInstructions()!.slice(0, 512)).toContain('freedraw_create_board');
  });

  it('that change something are missing when the person only allowed reading', async () => {
    const ai = await connected({ scope: 'boards:read offline_access' });
    const { tools } = await ai.client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(
      ['download_board', 'list_boards', 'list_versions', 'read_board', 'see_board', 'show_board'].map((name) => `freedraw_${name}`),
    );
    expect(tools.every((t) => t.annotations?.readOnlyHint)).toBe(true);
    await expect(ai.raw('create_board', { title: 'x' })).rejects.toThrow();
  });

  it('reach the boards of one person only', async () => {
    const other = await signUp('Omar');
    const secret = await other.board('سر');
    await other.sync(secret, { elements: [shape('a')], push: 'p1' });
    await other.share(secret, 'edit');
    const ai = await connected();
    for (const [name, args] of Object.entries({
      read_board: {}, see_board: {}, show_board: {}, turn_slide: { to: 'next' }, list_versions: {}, download_board: { format: 'png' }, draw: { items: [{ type: 'text', text: 'x' }] },
      delete_items: { items: ['a'] }, trash_board: {}, restore_board: {}, share_board: { mode: 'edit' }, duplicate_board: {}, update_board: { title: 'x' },
      save_version: { name: 'x' }, add_picture: { data: 'AAAA' },
    })) {
      expect(await ai.refused(name, { board: secret, ...args }), name).toMatch(/no such board|no picture/);
    }
    expect((await ai.call('list_boards')).total).toBe(0);
  });

  it('explain wrong values', async () => {
    const ai = await connected();
    const { board } = await ai.call('create_board', { title: 'x' });
    expect(await ai.refused('read_board', { board: 'no/such' })).toContain('freedraw_list_boards');
    expect(await ai.refused('draw', { board, items: [{ type: 'shape', titel: 'x' }] })).toContain('titel');
    expect(await ai.refused('draw', { board, items: [{ type: 'pen', points: [[0, 0], [1, 1]], cells: [['x']] }] })).toContain('"cells" means nothing');
    expect(await ai.refused('draw', { board, items: [{ type: 'arrow', from: 'nowhere', to: 'there' }] })).toContain('no item "nowhere"');
    expect(await ai.refused('draw', { board, items: [{ type: 'text', text: 'x', link: 'javascript:alert(1)' }] })).toContain('cannot be a link');
    expect(await ai.refused('edit_items', { board, changes: [{ id: 'gone', title: 'x' }] })).toContain('no item "gone"');
    // Nothing of a refused call is saved.
    expect((await ai.call('read_board', { board })).total).toBe(0);
  });
});

describe('boards', () => {
  it('are created empty, from templates and from text', async () => {
    const ai = await connected();
    const empty = await ai.call('create_board', { title: 'Plan', language: 'en', paper: 'grid' });
    expect((await ai.call('read_board', { board: empty.link })).board).toMatchObject({ id: empty.board, title: 'Plan', language: 'en', paper: 'grid' });

    const kanban = await ai.call('create_board', { template: 'kanban', language: 'en' });
    const read = await ai.call('read_board', { board: kanban.board });
    expect(read.total).toBeGreaterThan(10);
    expect(read.board).toMatchObject({ title: 'Task board', language: 'en' });

    const flow = await ai.call('create_board', { diagram: '# الشراء\nطلب -> اعتماد : بعد المراجعة\nاعتماد -> شراء [جاهز]' });
    const drawn = await ai.call('read_board', { board: flow.board, types: ['shape', 'arrow'] });
    expect(drawn.board).toMatchObject({ title: 'الشراء', language: 'ar' });
    expect(drawn.items.filter((i: { type: string }) => i.type === 'arrow')).toHaveLength(2);
    // Right to left: the first step has the larger x.
    const at = (word: string) => drawn.items.find((i: { title?: { ar?: string } }) => i.title?.ar === word).box[0];
    expect(at('طلب')).toBeGreaterThan(at('اعتماد'));
  });

  it('are renamed, starred, found, copied, trashed and restored', async () => {
    const ai = await connected();
    const { board } = await ai.call('create_board', { title: 'Budget' });
    await ai.call('draw', { board, items: [{ type: 'note', title: 'Rent' }] });
    const { board: row } = await ai.call('update_board', {
      board, title: 'Budget 2027', starred: true, paper: 'lines', status_names: { done: { ar: 'مدفوع', en: 'Paid' } },
    });
    expect(row).toMatchObject({ title: 'Budget 2027', starred: true });
    expect((await ai.call('read_board', { board })).board).toMatchObject({ paper: 'lines', status_names: { done: { ar: 'مدفوع', en: 'Paid' } } });
    expect((await ai.call('list_boards', { filter: 'starred' })).total).toBe(1);
    expect((await ai.call('list_boards', { query: 'rent' })).total).toBe(1);

    const copy = await ai.call('duplicate_board', { board });
    expect(copy.title).toBe('Budget 2027 (copy)');
    expect((await ai.call('read_board', { board: copy.board })).items).toMatchObject([{ title: { en: 'Rent' } }]);

    await ai.call('trash_board', { board });
    expect(await ai.refused('draw', { board, items: [{ type: 'text', text: 'x' }] })).toContain('freedraw_restore_board');
    expect((await ai.call('list_boards')).total).toBe(1);
    expect((await ai.call('list_boards', { filter: 'trash' })).boards).toMatchObject([{ id: board, trashed: expect.any(String) }]);
    await ai.call('restore_board', { board });
    expect((await ai.call('list_boards')).total).toBe(2);
  });

  it('keep their names apart from their other settings', async () => {
    const ai = await connected();
    const { board } = await ai.call('create_board', { title: 'x', language: 'en' });
    await ai.call('update_board', { board, status_names: { done: { en: 'Paid' } } });
    // The side that was not named still says what it always says.
    expect((await ai.call('read_board', { board })).board.status_names).toEqual({ done: { ar: 'مُنجَز', en: 'Paid' } });
    await ai.call('update_board', { board, status_names: { done: '' } });
    expect((await ai.call('read_board', { board })).board).toMatchObject({ title: 'x', status_names: {} });
  });

  it('are made from files', async () => {
    const ai = await connected();
    const scene: Scene = { format: 'freedraw', v: 1, title: 'ملف', settings: { baseLang: 'ar', paper: 'plain', statusNames: {} }, elements: [shape('a')], files: {} };
    const opened = await ai.call('open_file', { content: JSON.stringify(scene) });
    expect(opened.title).toBe('ملف');
    expect((await ai.call('read_board', { board: opened.board })).total).toBe(1);
    const theirs = { type: 'excalidraw', version: 2, elements: [{ id: 'x', type: 'rectangle', x: 0, y: 0, width: 100, height: 50, isDeleted: false }] };
    expect((await ai.call('open_file', { title: 'Theirs', content: JSON.stringify(theirs) })).title).toBe('Theirs');
    expect(await ai.refused('open_file', { content: 'hello' })).toContain('neither a .freedraw');

    const { upload_link } = await ai.call('open_file', { title: 'Sent' });
    const res = await new Visitor().raw('PUT', upload_link, new TextEncoder().encode(JSON.stringify(scene)));
    expect(res.status).toBe(200);
    expect((await ai.call('list_boards', { query: 'sent' })).total).toBe(1);
    const large = await new Visitor().raw('PUT', upload_link, new Uint8Array(4 * 1024 * 1024 + 1));
    expect(large.status).toBe(413);
    expect(((await large.json()) as { error: string }).error).toContain('up to 4 MB');
  });

  it('come with the items of a diagram, and with what is still missing in it', async () => {
    const ai = await connected();
    const { items, notes } = await ai.call('create_board', { diagram: 'طلب | Request -> هل يكتمل؟ | Complete?\n  نعم | Yes -> شراء\n  لا | No ~> طلب\nWho pays?' });
    const says = Object.fromEntries(items.filter((i: { type: string }) => i.type === 'arrow').map((i: { text: string; id: string }) => [i.text, i.id]));
    expect(Object.keys(says)).toEqual(expect.arrayContaining(['نعم', 'لا']));
    expect(notes).toEqual([expect.stringContaining('"Who pays?" leads nowhere')]);
  });
});

describe('drawing', () => {
  it('places items in reading order and ties arrows to them', async () => {
    const ai = await connected();
    const { board } = await ai.call('create_board', { title: 'مسار' });
    const { items, overlaps } = await ai.call('draw', {
      board,
      items: [
        { type: 'arrow', from: 'a', to: 'b', label: { ar: 'يرسل', en: 'sends' } },
        { type: 'shape', ref: 'a', title: 'طلب', status: 'done' },
        { type: 'shape', ref: 'b', title: 'اعتماد', near: { item: 'a' }, shape: 'diamond', fill: 'yellow' },
        { type: 'note', title: 'تذكير', body: 'قبل الخميس', near: { item: 'b', side: 'below' } },
      ],
    });
    expect(overlaps).toBeUndefined();
    const [arrow, a, b, note] = items;
    expect(b.box[0] + b.box[2]).toBeLessThan(a.box[0]);
    expect(note.box[1]).toBeGreaterThanOrEqual(b.box[1] + b.box[3]);
    const stored = await elementsOf(ai.person, board);
    expect(stored.find((el) => el.id === arrow.id)).toMatchObject({ type: 'line', start: { id: a.id }, end: { id: b.id }, label: { ar: 'يرسل', en: 'sends' } });
    expect(stored.find((el) => el.id === b.id)).toMatchObject({ kind: 'diamond', fill: '#ffec99', fillStyle: 'hachure' });
    const read = await ai.call('read_board', { board });
    expect(read.items.map((i: { id: string }) => i.id)).toEqual([a.id, b.id, note.id, arrow.id]);
    expect(read.items.at(-1)).toMatchObject({ type: 'arrow', from: a.id, to: b.id });
  });

  it('keeps arrows apart that connect the same two items', async () => {
    const ai = await connected();
    const { board } = await ai.call('create_board', { title: 'Back and forth', language: 'en' });
    const { items: [a, b, there, back] } = await ai.call('draw', {
      board,
      items: [
        { type: 'shape', ref: 'a', title: 'Ask' }, { type: 'shape', ref: 'b', title: 'Answer' },
        { type: 'arrow', from: 'a', to: 'b', label: 'asks' }, { type: 'arrow', from: 'b', to: 'a', label: 'answers', kind: 'return' },
      ],
    });
    const middle = ({ box }: { box: number[] }) => box[1] + box[3] / 2;
    expect(Math.abs(middle(there) - middle(back))).toBeGreaterThan(30);
    // One more, later: those that are there stay where they are.
    const { items: [third] } = await ai.call('draw', { board, items: [{ type: 'arrow', from: a.id, to: b.id }] });
    const read = await ai.call('read_board', { board, items: [there.id, back.id] });
    expect(read.items.map(middle)).toEqual([there, back].map(middle));
    expect(Math.min(...[there, back].map((line) => Math.abs(middle(line) - middle(third))))).toBeGreaterThan(5);
  });

  it('draws every type', async () => {
    const ai = await connected();
    const { board } = await ai.call('create_board', { title: 'All', language: 'en' });
    const { items } = await ai.call('draw', {
      board,
      items: [
        { type: 'text', text: 'Heading', fontSize: 40, underline: true },
        { type: 'table', cells: [['Task', 'Owner'], ['Paint', 'Sara'], ['Clean']] },
        { type: 'timeline', title: 'Plan', milestones: [{ title: 'Start', body: 'May', status: 'done' }, { title: 'End' }] },
        { type: 'legend' },
        { type: 'pen', mode: 'marker', points: [[0, 0], [20, 30, 0.8], [40, 0]], color: 'red' },
        { type: 'frame', title: 'Step 1', ref: 'f' },
        { type: 'shape', title: 'In it', in: 'f' },
        { type: 'shape', title: 'Beside it', in: 'f' },
        { type: 'arrow', points: [[0, 500], [200, 600]], kind: 'plain' },
      ],
    });
    expect(items.map((i: { type: string }) => i.type)).toEqual(['text', 'table', 'timeline', 'legend', 'pen', 'frame', 'shape', 'shape', 'arrow']);
    const frame = items[5];
    for (const inner of [items[6], items[7]]) {
      expect(inner.box[0]).toBeGreaterThan(frame.box[0]);
      expect(inner.box[0] + inner.box[2]).toBeLessThan(frame.box[0] + frame.box[2]);
    }
    const inside = await ai.call('read_board', { board, frame: frame.id });
    expect(inside.total).toBe(2);
    expect(inside.items[0]).toMatchObject({ title: { en: 'In it' }, frame: frame.id });
    const table = (await ai.call('read_board', { board, types: ['table'] })).items[0];
    expect(table.cells).toEqual([[{ en: 'Task' }, { en: 'Owner' }], [{ en: 'Paint' }, { en: 'Sara' }], [{ en: 'Clean' }, {}]]);
  });

  it('adds a diagram beside what is there', async () => {
    const ai = await connected();
    const { board } = await ai.call('create_board', { title: 'Two', language: 'en' });
    const [first] = (await ai.call('draw', { board, items: [{ type: 'shape', title: 'Here' }] })).items;
    const { items, overlaps } = await ai.call('draw_diagram', { board, text: 'Ask -> Answer\nIs it fine?\n  yes -> Done' });
    expect(overlaps).toBeUndefined();
    expect(items.length).toBeGreaterThan(5);
    expect(Math.min(...items.map((i: { box: number[] }) => i.box[0]))).toBeGreaterThan(first.box[0] + first.box[2]);
  });

  it('takes pictures, but does not fetch them', async () => {
    const ai = await connected();
    const { board } = await ai.call('create_board', { title: 'Pictures' });
    const { createCanvas } = await import('@napi-rs/canvas');
    const png = createCanvas(300, 150).toBuffer('image/png');
    const { item } = await ai.call('add_picture', { board, data: png.toString('base64'), alt: { ar: 'صورة', en: 'Picture' }, w: 200 });
    expect(item.box.slice(2)).toEqual([200, 100]);
    const { upload_link } = await ai.call('add_picture', { board });
    expect((await new Visitor().raw('PUT', upload_link, new Uint8Array(png))).status).toBe(200);
    expect((await new Visitor().raw('PUT', upload_link, new TextEncoder().encode('hello'))).status).toBe(422);
    const [picture] = await elementsOf(ai.person, board);
    expect((await ai.person.raw('GET', `/api/drawings/${board}/files/${(picture as Extract<El, { type: 'image' }>).fileId}`)).headers.get('content-type')).toBe('image/webp');
    expect(await ai.refused('add_picture', { board, data: 'https://example.com/a.png' })).toContain('no picture');
    // A copy brings its pictures along.
    const copy = await ai.call('duplicate_board', { board });
    expect((await elementsOf(ai.person, copy.board)).filter((el) => el.type === 'image')).toHaveLength(2);
  });
});
