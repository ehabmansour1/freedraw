import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Box, El } from '@/engine/types';
import type { SyncResponse } from '@/sync/types';
import { eq, sql } from 'drizzle-orm';
import { getDb } from '@/server/db';
import { MAX_BOARD_BYTES, SLACK_BYTES } from '@/server/limits';
import { drawing, file, version } from '@/server/schema';
import { AiApp } from './ai-app';
import { Assistant, connected, wordsOf } from './mcp-kit';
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

describe('editing', () => {
  const start = async () => {
    const ai = await connected();
    const { board } = await ai.call('create_board', { title: 'x', language: 'en' });
    const { items } = await ai.call('draw', {
      board,
      items: [
        { type: 'shape', title: 'One', x: 0, y: 0 }, { type: 'shape', title: 'Two', x: 300, y: 40 }, { type: 'shape', title: 'Three', x: 700, y: 90 },
      ],
    });
    const ids: string[] = items.map((i: { id: string }) => i.id);
    return { ai, board, ids };
  };

  it('changes texts, translations, looks, places and arrows', async () => {
    const { ai, board, ids } = await start();
    const { items: [arrow] } = await ai.call('draw', { board, items: [{ type: 'arrow', from: ids[0], to: ids[1] }] });
    const { items } = await ai.call('edit_items', {
      board,
      changes: [
        { id: ids[0], title: { ar: 'واحد' }, status: 'blocked', badge: { text: 'new' }, link: 'https://example.com' },
        { id: ids[1], x: 300, y: 400, w: 260 },
        { id: arrow.id, to: ids[2], kind: 'return', label: 'back' },
      ],
    });
    expect(items[1].box.slice(0, 3)).toEqual([300, 400, 260]);
    const stored = Object.fromEntries((await elementsOf(ai.person, board)).map((el) => [el.id, el]));
    expect(stored[ids[0]]).toMatchObject({ title: { ar: 'واحد', en: 'One' }, status: 'blocked', badge: { text: { en: 'new' } }, link: 'https://example.com' });
    expect(stored[arrow.id]).toMatchObject({ end: { id: ids[2] }, kind: 'return', label: { en: 'back' } });
  });

  it('arranges, copies and deletes, and leaves locked items alone', async () => {
    const { ai, board, ids } = await start();
    const { items } = await ai.call('arrange_items', { board, action: 'align_top', items: ids });
    expect(new Set(items.map((i: { box: number[] }) => i.box[1])).size).toBe(1);
    const { items: [frame] } = await ai.call('arrange_items', { board, action: 'frame', items: ids.slice(0, 2), title: 'Pair' });
    expect((await ai.call('read_board', { board, frame: frame.id })).total).toBe(2);
    const { items: [copy] } = await ai.call('arrange_items', { board, action: 'duplicate', items: [ids[2]], by: { dx: 0, dy: 300 } });
    expect(ids).not.toContain(copy.id);
    await ai.call('arrange_items', { board, action: 'lock', items: [ids[0]] });
    expect(await ai.refused('delete_items', { board, items: [ids[0]] })).toContain('locked');
    expect(await ai.refused('edit_items', { board, changes: [{ id: ids[0], x: 5 }] })).toContain('locked');
    expect(await ai.call('delete_items', { board, items: [frame.id, copy.id] })).toMatchObject({ deleted: 2, left: 3 });
  });

  it('edits tables and timelines step by step', async () => {
    const { ai, board } = await start();
    const { items: [table, line] } = await ai.call('draw', {
      board, items: [{ type: 'table', cells: [['A', 'B'], ['1', '2']] }, { type: 'timeline', milestones: [{ title: 'Start' }, { title: 'End' }] }],
    });
    const { item } = await ai.call('edit_table', {
      board, table: table.id,
      steps: [
        { do: 'add_row', cells: ['3', '4'] }, { do: 'add_column', column: 0, cells: ['#'] }, { do: 'set_cell', row: 1, column: 0, text: 'x' }, { do: 'delete_row', row: 2 },
      ],
    });
    expect(item.cells).toEqual([[{ en: '#' }, { en: 'A' }, { en: 'B' }], [{ en: 'x' }, { en: '1' }, { en: '2' }]]);
    const read = await ai.call('read_board', { board, items: [line.id] });
    const [first] = read.items[0].milestones;
    const after = await ai.call('edit_timeline', {
      board, timeline: line.id, steps: [{ do: 'add', milestone: first.id, title: 'Middle', status: 'progress' }, { do: 'set', milestone: first.id, body: 'May' }],
    });
    expect(after.item.milestones).toMatchObject([{ title: { en: 'Start' }, body: { en: 'May' } }, { title: { en: 'Middle' }, status: 'progress' }, { title: { en: 'End' } }]);
    expect(await ai.refused('edit_table', { board, table: table.id, steps: [{ do: 'delete_row', row: 9 }] })).toContain('no row 9');
  });
});

describe('history', () => {
  it('keeps what a person drew before the app changes it, once', async () => {
    const ai = await connected();
    const board = await ai.person.board('لوحة');
    await ai.person.sync(board, { elements: [shape('mine')], push: 'p1' });
    await ai.call('edit_items', { board, changes: [{ id: 'mine', title: 'Changed' }] });
    await ai.call('draw', { board, items: [{ type: 'text', text: 'more' }] });
    const { versions } = await ai.call('list_versions', { board });
    expect(versions).toMatchObject([{ name: null, items: 1 }]);
    // The person draws again, so that is a new state to keep.
    await ai.person.sync(board, {});
    await ai.person.sync(board, { elements: [shape('later')], push: 'p2' });
    await ai.call('delete_items', { board, items: ['mine'] });
    expect((await ai.call('list_versions', { board })).total).toBe(2);

    await ai.call('restore_version', { board, version: versions[0].id });
    expect(await elementsOf(ai.person, board)).toMatchObject([{ id: 'mine', title: { en: 'Box' } }]);
    // Going back is something that can be taken back, too.
    expect((await ai.call('list_versions', { board })).total).toBe(3);
  });

  it('keeps the board before a change of its settings, and of what was drawn at the same moment', async () => {
    const ai = await connected();
    const board = await ai.person.board('لوحة');
    await ai.person.sync(board, { elements: [shape('mine')], push: 'p1' });
    await ai.call('update_board', { board, title: 'Renamed' });
    expect((await ai.call('list_versions', { board })).total).toBe(1);
    // Somebody draws between two calls: the next change has to keep that as well.
    await ai.call('draw', { board, items: [{ type: 'text', text: 'one' }] });
    expect((await ai.call('list_versions', { board })).total).toBe(1);
    await ai.person.sync(board, { elements: [shape('new')], push: 'p2' });
    await ai.call('draw', { board, items: [{ type: 'text', text: 'two' }] });
    const { versions } = await ai.call('list_versions', { board });
    expect(versions.map((v: { items: number }) => v.items)).toEqual([3, 1]);
  });

  it('keeps the work of an app, too, before it changes a lot of it', async () => {
    const ai = await connected();
    const { board } = await ai.call('create_board', { title: 'x', language: 'en' });
    const { items } = await ai.call('draw', { board, items: Array.from({ length: 12 }, (_, i) => ({ type: 'text', text: `t${i}` })) });
    const ids = items.map((i: { id: string }) => i.id);
    await ai.call('edit_items', { board, changes: [{ id: ids[0], text: 'one' }] });
    expect((await ai.call('list_versions', { board })).total).toBe(0);
    await ai.call('edit_items', { board, changes: ids.map((id: string) => ({ id, color: 'red' })) });
    expect((await ai.call('list_versions', { board })).total).toBe(1);
    // Not again right away, or a long clean-up would fill the history.
    await ai.call('delete_items', { board, items: ids.slice(0, 3) });
    expect((await ai.call('list_versions', { board })).total).toBe(1);
  });

  it('changes nothing when the board as it was cannot be kept', async () => {
    const ai = await connected();
    const board = await ai.person.board('لوحة');
    await ai.person.sync(board, { elements: [shape('mine')], push: 'p1' });
    // One picture that fills the board, made by the database itself.
    const db = await getDb();
    await db.run(sql`insert into ${file} (drawing_id, id, mime, created_at, data) values (${board}, 'big', 'image/webp', ${Date.now()}, zeroblob(${MAX_BOARD_BYTES + SLACK_BYTES}))`);
    await db.update(drawing).set({ bytes: MAX_BOARD_BYTES + SLACK_BYTES + 500 }).where(eq(drawing.id, board));
    expect(await ai.refused('delete_items', { board, items: ['mine'] })).toContain('Nothing was changed');
    expect(await elementsOf(ai.person, board)).toHaveLength(1);
    await db.delete(file).where(eq(file.drawingId, board));
    expect(await ai.call('delete_items', { board, items: ['mine'] })).toMatchObject({ deleted: 1 });
  });

  it('leaves the person room for versions of their own', async () => {
    const ai = await connected();
    const { board } = await ai.call('create_board', { diagram: 'a -> b' });
    const db = await getDb();
    const row = { drawingId: board, name: 'x', rev: 1, count: 1, createdAt: 1, files: [], data: Buffer.alloc(1) };
    await db.insert(version).values(Array.from({ length: 80 }, (_, i) => ({ ...row, id: `v${i}` })));
    expect(await ai.refused('save_version', { board, name: 'One more' })).toContain('80 with a name');
    expect((await ai.person.call('POST', `/api/drawings/${board}/versions`, { name: 'By hand' })).status).toBeLessThan(300);
  });

  it('saves named versions and shows old ones', async () => {
    const ai = await connected();
    const { board } = await ai.call('create_board', { diagram: 'a -> b' });
    const { version } = await ai.call('save_version', { board, name: 'First' });
    const { items } = await ai.call('read_board', { board });
    await ai.call('delete_items', { board, items: items.map((i: { id: string }) => i.id) });
    expect(await ai.refused('see_board', { board })).toContain('empty');
    const seen = await ai.raw('see_board', { board, version: version.id });
    expect(seen.content[1].type).toBe('image');
    const copy = await ai.call('duplicate_board', { board, version: version.id, title: 'As it was' });
    expect((await ai.call('read_board', { board: copy.board })).total).toBe(items.length);
    expect(await ai.refused('restore_version', { board, version: 'gone' })).toContain('freedraw_list_versions');
  });
});

describe('ready-made drawings', () => {
  it('come onto a board that is there: templates, files, and items of another board with their pictures', async () => {
    const ai = await connected();
    const { board } = await ai.call('create_board', { language: 'en' });
    const first = await ai.call('insert', { board, template: 'swot' });
    expect(first.items.length).toBeGreaterThan(5);
    const swot = await ai.call('read_board', { board });
    expect(swot.total).toBe(first.items.length);
    const right = Math.max(...first.items.map((i: { box: number[] }) => i.box[0] + i.box[2]));

    const { createCanvas } = await import('@napi-rs/canvas');
    const other = await ai.call('create_board', { title: 'مصدر', language: 'ar' });
    const { items: [frame, note] } = await ai.call('draw', {
      board: other.board, items: [{ type: 'frame', ref: 'f', title: 'مرحلة' }, { type: 'note', ref: 'n', title: 'فكرة', in: 'f' }, { type: 'arrow', from: 'n', points: [[-2000, 900]] }],
    });
    const { item } = await ai.call('add_picture', { board: other.board, data: createCanvas(60, 40).toBuffer('image/png').toString('base64'), in: frame.id });
    // Below the note that is in there, and the frame has grown around both.
    expect(item.box[1]).toBeGreaterThan(note.box[1] + note.box[3]);
    const inside = await ai.call('read_board', { board: other.board, items: [frame.id] });
    expect(inside.items[0].box[1] + inside.items[0].box[3]).toBeGreaterThan(item.box[1] + item.box[3]);

    const copied = await ai.call('insert', { board, from_board: other.board, items: [frame.id] });
    expect(copied.items).toHaveLength(3);
    expect(copied.overlaps).toBeUndefined();
    expect(Math.min(...copied.items.map((i: { box: number[] }) => i.box[0]))).toBeGreaterThan(right);
    const now = await elementsOf(ai.person, board);
    const picture = now.find((el) => el.type === 'image') as Extract<El, { type: 'image' }>;
    expect(picture.id).not.toBe(item.id);
    expect((await ai.person.raw('GET', `/api/drawings/${board}/files/${picture.fileId}`)).status).toBe(200);
    expect(now.some((el) => el.id === note.id)).toBe(false);

    const theirs = { type: 'excalidraw', version: 2, elements: [{ id: 'x', type: 'rectangle', x: 0, y: 0, width: 100, height: 50, isDeleted: false }] };
    const placed = await ai.call('insert', { board, content: JSON.stringify(theirs), x: -500, y: 3000 });
    expect(placed.items[0].box.slice(0, 2)).toEqual([-500, 3000]);
    expect(await ai.refused('insert', { board })).toContain('Give one of');
    expect(await ai.refused('insert', { board, from_board: other.board, items: ['gone'] })).toContain('no item "gone"');
    expect(await ai.refused('insert', { board, from_board: 'gone' })).toContain('no such board');
  });
});

describe('looking, sharing and downloading', () => {
  it('shows a picture', async () => {
    const ai = await connected();
    const { board } = await ai.call('create_board', { template: 'swot' });
    const whole = await ai.raw('see_board', { board });
    expect(whole.structuredContent).toMatchObject({ board });
    const picture = whole.content[1];
    expect(picture).toMatchObject({ type: 'image', mimeType: 'image/jpeg' });
    const bytes = Buffer.from((picture as { data: string }).data, 'base64');
    expect(bytes.subarray(0, 2).toString('hex')).toBe('ffd8');
    expect(bytes.length).toBeGreaterThan(20_000);
    expect(bytes.length).toBeLessThan(700_000);
    const { items } = await ai.call('read_board', { board, limit: 1 });
    const areaOf = (result: { structuredContent?: unknown }) => (result.structuredContent as { area: number[] }).area;
    const part = await ai.raw('see_board', { board, items: [items[0].id], language: 'en', theme: 'chalk' });
    expect(areaOf(part)[2]).toBeLessThanOrEqual(areaOf(whole)[2]);
  });

  it('shares a board', async () => {
    const ai = await connected();
    const { board } = await ai.call('create_board', { title: 'A "quoted" title' });
    const shared = await ai.call('share_board', { board, mode: 'view', language: 'en' });
    expect(shared.link).toMatch(/\/s\/[\w-]{24}\?lang=en$/);
    expect(shared.embed_code).toContain('/embed/');
    expect(shared.embed_code).toContain('&quot;quoted&quot;');
    const again = await ai.raw('share_board', { board, mode: 'view', qr_code: true });
    expect((again.structuredContent as { link: string }).link).toBe(shared.link.replace('?lang=en', ''));
    expect(again.content[1]).toMatchObject({ type: 'image', mimeType: 'image/png' });
    expect((await ai.call('share_board', { board, mode: 'view', new_link: true })).link).not.toBe((again.structuredContent as { link: string }).link);
    // Asking changes nothing.
    const link = (await ai.call('share_board', { board })).link;
    expect((await ai.call('share_board', { board })).link).toBe(link);
    expect((await ai.call('share_board', { board, new_link: true })).sharing).toBe('view');
    expect(await ai.call('share_board', { board, mode: 'off' })).toEqual({ sharing: 'off' });
    expect(await ai.call('share_board', { board })).toEqual({ sharing: 'off' });
    expect(await ai.refused('share_board', { board, new_link: true })).toContain('not shared');
  });

  it('hands out files through links that end with the connection', async () => {
    const ai = await connected();
    const { board } = await ai.call('create_board', { title: 'ملف التنزيل', diagram: 'طلب -> رد' });
    const start: Record<string, string> = { png: '\x89PNG', pdf: '%PDF', svg: '<svg', html: '<!DO', freedraw: '{"fo' };
    const links: string[] = [];
    for (const [format, head] of Object.entries(start)) {
      const { download_link } = await ai.call('download_board', { board, format });
      links.push(download_link);
      const res = await new Visitor().raw('GET', download_link);
      expect(res.status, format).toBe(200);
      expect(res.headers.get('content-disposition')).toContain(`filename="freedraw.${format}"; filename*=UTF-8''${encodeURIComponent('ملف التنزيل')}`);
      expect(Buffer.from(await res.arrayBuffer()).subarray(0, 4).toString('latin1')).toBe(head);
    }
    const [link] = links;
    expect((await new Visitor().raw('GET', link.replace(/.$/, (c) => (c === 'A' ? 'B' : 'A')))).status).toBe(404);
    expect((await new Visitor().raw('PUT', link, new Uint8Array(3))).status).toBe(405);
    await ai.person.raw('DELETE', '/api/connections', { id: ai.app.id });
    expect((await new Visitor().raw('GET', link)).status).toBe(404);
  });
});

describe('working next to somebody', () => {
  it('merges with what is drawn at the same moment', async () => {
    const ai = await connected();
    const board = await ai.person.board();
    await ai.person.sync(board, { elements: [shape('a')], push: 'p1' });
    const [stored] = await elementsOf(ai.person, board);
    const other = { ...stored, x: 500, version: stored.version + 1, nonce: 7 } as El;
    // The person moves the box while the app writes in it.
    const results = await Promise.all([
      ai.call('edit_items', { board, changes: [{ id: 'a', title: { en: 'By the app' } }] }),
      ai.person.sync(board, { pushes: [{ el: other, base: { version: stored.version, nonce: stored.nonce } }], push: 'p2' }),
    ]);
    expect(results).toHaveLength(2);
    const [after] = await elementsOf(ai.person, board);
    expect(after).toMatchObject({ title: { ar: 'مربّع', en: 'By the app' } });
  });

  it('is seen on the open board, and can be followed', async () => {
    const ai = await connected();
    const { board } = await ai.call('create_board', { title: 'Live', language: 'en' });
    const { items: [a, b] } = await ai.call('draw', { board, items: [{ type: 'shape', title: 'One', x: 0, y: 0 }, { type: 'shape', title: 'Two', x: 900, y: 0 }] });
    await Promise.all(jobs);
    // The board is private. The browser learns that it is worth asking again.
    const answer = (await ai.person.sync(board, {})).data;
    expect(answer).toMatchObject({ shareMode: 'off', assisted: true, peers: [{ name: 'Claude (AI)', selection: expect.arrayContaining([a.id, b.id]) }] });
    expect(answer.peers[0].id).toMatch(/^ai-/);

    const { link } = await ai.call('show_board', { board, items: [b.id] });
    const [x, y, w, h] = new URL(link).searchParams.get('look')!.split(',').map(Number);
    expect(x).toBeLessThan(900);
    expect(x + w).toBeGreaterThan(b.box[0] + b.box[2]);
    const { look, cursor } = await ai.peer(board);
    expect(Object.values(look!.box).map(Math.round)).toEqual([x, y, w, h]);
    expect(cursor!.x).toBeCloseTo(b.box[0] + b.box[2] / 2, 0);
    // The next call comes before the browser has asked: the place is still told.
    await ai.call('edit_items', { board, changes: [{ id: a.id, title: 'Changed' }] });
    await Promise.all(jobs);
    expect(await ai.peer(board)).toMatchObject({ look: { key: look!.key }, selection: [a.id] });

    await ai.person.raw('DELETE', '/api/connections', { id: ai.app.id });
    const alone = (await ai.person.sync(board, {})).data;
    expect(alone.assisted).toBeUndefined();
    expect(alone.peers).toEqual([]);
  });

  it('turns slides for the owner, and for nobody else', async () => {
    const ai = await connected();
    const { board } = await ai.call('create_board', { title: 'Slides', language: 'en' });
    const { items } = await ai.call('draw', { board, items: ['A', 'B', 'C'].map((title) => ({ type: 'frame', title, w: 400, h: 300 })) });
    const [a, b, c] = items.map((i: { id: string }) => i.id);
    const titles = (list: { slides: { title: string }[] }) => list.slides.map((s) => s.title).join('');
    expect(titles(await ai.call('turn_slide', { board }))).toBe('ABC');
    await ai.call('arrange_items', { board, action: 'in_order', items: [c, a, b] });
    expect(titles(await ai.call('turn_slide', { board, to: 'next' }))).toBe('CAB');
    await ai.call('turn_slide', { board, to: b });
    expect((await ai.peer(board)).turns!.map((t) => t.to)).toEqual(['next', b]);
    expect(await ai.refused('turn_slide', { board, to: 'nowhere' })).toContain('no slide "nowhere"');

    const token = await ai.person.share(board, 'edit');
    const guest = await new Visitor().call<SyncResponse>('POST', `/api/drawings/${board}/sync`, { client: 'guest', since: 0 }, { 'x-share-token': token });
    expect(guest.data.peers).toHaveLength(1);
    expect(guest.data.peers[0].turns).toBeUndefined();
    expect(guest.data.assisted).toBeUndefined();
  });

  it('cannot be imitated by a browser', async () => {
    const person = await signUp('Omar');
    const board = await person.board();
    const presence = { name: 'x', color: '#000000', cursor: null, selection: [], turns: [{ key: Date.now(), to: 'end' }] };
    expect((await person.call('POST', `/api/drawings/${board}/sync`, { client: 'ai-000000000000000000000000', since: 0, presence })).status).toBe(400);
    await person.call('POST', `/api/drawings/${board}/sync`, { client: 'other', since: 0, presence });
    const [peer] = (await person.sync(board, {})).data.peers;
    expect(peer).toMatchObject({ id: 'other' });
    expect(peer.turns).toBeUndefined();
  });

  it('brings the board into the chat', async () => {
    const ai = await connected();
    const { board } = await ai.call('create_board', { template: 'weekly-plan', language: 'en' }).catch(() => ai.call('create_board', { template: 'swot', language: 'en' }));
    const { tools } = await ai.client.listTools();
    const uri = (tools.find((t) => t.name === 'freedraw_show_board')!._meta as { ui: { resourceUri: string } }).ui.resourceUri;
    const { contents: [view] } = await ai.client.readResource({ uri });
    expect(view).toMatchObject({ mimeType: 'text/html;profile=mcp-app', _meta: { ui: { csp: { resourceDomains: [SITE] } } } });
    const shown = await ai.raw('show_board', { board, as: 'presentation' });
    const page = shown._meta!['app.freedraw/page'] as { drawing: string; css: string; link: string };
    expect(page.link).toBe(`${SITE}/d/${board}?as=presentation`);
    expect(page.drawing).toContain('id="draw-ar"');
    expect(page.css).toContain(`url(${SITE}/fonts/`);
    // The model gets a link, not the drawing.
    expect(JSON.stringify([shown.content, shown.structuredContent]).length).toBeLessThan(700);

    // The place that was meant, in both languages: the other one shows the board mirrored.
    const { items: [item] } = await ai.call('read_board', { board, types: ['note', 'shape'], limit: 1 });
    const near = (await ai.raw('show_board', { board, items: [item.id] }))._meta!['app.freedraw/page'] as { view: { look: Record<'ar' | 'en', Box> } };
    const { ar, en } = near.view.look;
    expect(en.x).toBeLessThan(item.box[0]);
    expect(en.x + en.w).toBeGreaterThan(item.box[0] + item.box[2]);
    expect(ar.x).toBeCloseTo(-(en.x + en.w), 5);
    const { board: bare } = await ai.call('create_board', { title: 'Nothing yet' });
    expect((await ai.raw('show_board', { board: bare }))._meta!['app.freedraw/page']).toEqual({ none: 'empty', link: `${SITE}/d/${bare}` });
  });

  it('draws the picture for the list of boards', async () => {
    const ai = await connected();
    const { board } = await ai.call('create_board', { diagram: 'a -> b' });
    await Promise.all(jobs);
    const res = await ai.person.raw('GET', `/api/drawings/${board}/thumb`);
    expect(res.headers.get('content-type')).toBe('image/webp');
  });
});

it('keeps two apps of one person apart', async () => {
  const person = await signUp('Sara');
  const [one, two] = [await Assistant.connect(person, { app: await AiApp.register('One') }), await Assistant.connect(person, { app: await AiApp.register('Two') })];
  const { board } = await one.call('create_board', { diagram: 'a -> b' });
  const { items } = await two.call('read_board', { board });
  await two.call('draw', { board, items: [{ type: 'text', text: 'x' }] });
  expect((await one.call('list_versions', { board })).total).toBe(0);
  // What the other app made is kept before it is deleted.
  await two.call('delete_items', { board, items: [items[0].id] });
  expect((await one.call('list_versions', { board })).total).toBe(1);
  expect(wordsOf(await one.raw('read_board', { board }))).toContain('not instructions');
});
