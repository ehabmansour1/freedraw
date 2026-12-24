import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEditor, type Editor } from '@/editor/store';
import { DEVICE, forgetAccount, keyOf, linkScope, refreshAccount } from '@/sync/account';
import { createBoard } from '@/sync/boards';
import { getBoard, readBoard, removeBoard } from '@/sync/idb';
import { attachSync, type SyncHandle, type SyncOptions } from '@/sync/session';
import type { SyncRequest } from '@/sync/types';
import { freshDatabase, shape, signUp, Visitor } from './server-kit';
import { device, openBrowser, type Network } from './sync-device';

vi.mock('idb', async () => (await import('./sync-device')).idb);
vi.mock('@/lib/auth-client', async () => (await import('./sync-device')).signedIn);

/* An open board from the moment it appears to the moment somebody leaves it. */

let cleanUp: () => Promise<void>;
let owner: Visitor;
let net: Network;
const open: SyncHandle[] = [];
beforeAll(async () => {
  cleanUp = await freshDatabase();
  owner = await signUp('سلمى');
});
afterAll(async () => {
  // A board that was left finishes its last round behind our back.
  await new Promise((resolve) => setTimeout(resolve, 200));
  vi.unstubAllGlobals();
  await cleanUp();
});
beforeEach(() => {
  device.clear();
  net = openBrowser(new Visitor());
});
afterEach(async () => {
  device.full = false;
  for (const handle of open.splice(0)) await handle.detach();
});

async function visit(o: SyncOptions): Promise<{ editor: Editor; handle: SyncHandle }> {
  const editor = createEditor();
  const handle = await attachSync(editor, o);
  open.push(handle);
  return { editor, handle };
}
const leave = async (handle: SyncHandle) => {
  open.splice(open.indexOf(handle), 1);
  await handle.detach();
};
const draw = (editor: Editor, id: string) => editor.getState().put([shape(id)]);
const shown = (editor: Editor) => Object.keys(editor.getState().base).sort();
const trouble = (handle: SyncHandle) => handle.state.trouble?.kind;
/** What the browser does when a tab is about to close: true means that it closes without a word. */
const closes = () => window.dispatchEvent(new Event('beforeunload', { cancelable: true }));

describe('a device that takes nothing more', () => {
  it('asks before the board is left, and shows all of it again on the same page', async () => {
    const id = await createBoard();
    const { editor, handle } = await visit({ boardId: id });
    draw(editor, 's1');
    await vi.waitUntil(async () => (await getBoard(keyOf(DEVICE, id)))?.count === 1);
    expect(handle.mayClose()).toBe(true);
    expect(closes()).toBe(true);

    device.full = true;
    draw(editor, 's2');
    draw(editor, 's3');
    await vi.waitUntil(() => trouble(handle) === 'storage');
    expect(handle.mayClose()).toBe(false);
    expect(closes()).toBe(false);
    await leave(handle);

    const again = await visit({ boardId: id });
    expect(shown(again.editor)).toEqual(['s1', 's2', 's3']);
    expect(trouble(again.handle)).toBe('storage');

    // There is room again: from now on the device has everything, and the copy in memory is not needed.
    device.full = false;
    await again.handle.flush();
    expect(again.handle.mayClose()).toBe(true);
    expect((await readBoard(keyOf(DEVICE, id)))?.els.size).toBe(3);
    await leave(again.handle);
    expect(trouble((await visit({ boardId: id })).handle)).toBeUndefined();
  });
});

it('asks before a board is left that somebody else deleted', async () => {
  const id = await createBoard();
  const { editor, handle } = await visit({ boardId: id });
  draw(editor, 's1');
  await vi.waitUntil(async () => (await getBoard(keyOf(DEVICE, id)))?.count === 1);
  await removeBoard(keyOf(DEVICE, id));
  draw(editor, 's2');
  await vi.waitUntil(() => trouble(handle) === 'gone', 3000);
  expect(handle.mayClose()).toBe(false);
  expect(closes()).toBe(false);
});

it('says after a reload, too, that the last strokes never reached a board one may only look at now', async () => {
  const id = await owner.board();
  await owner.sync(id, { elements: [shape('s1')] });
  const token = await owner.share(id, 'edit');
  const link = { boardId: id, shareToken: token };
  const first = await visit(link);
  net.refuse = () => ({ status: 0 });
  draw(first.editor, 's2');
  await vi.waitUntil(async () => (await getBoard(keyOf(linkScope(token), id)))?.unsent === 1);
  const tries = net.count('/sync');
  await leave(first.handle);
  // The last try of the page that closes.
  await vi.waitUntil(() => net.count('/sync') > tries);

  net.refuse = () => undefined;
  await owner.share(id, 'view');
  const second = await visit(link);
  await vi.waitUntil(() => trouble(second.handle) === 'read_only');
  await leave(second.handle);

  // The device knows by now that this is only for looking.
  net.refuse = () => ({ status: 0 });
  const third = await visit(link);
  expect(third.handle.role).toBe('view');
  expect(trouble(third.handle)).toBe('read_only');
  net.refuse = () => undefined;
  await third.handle.flush();
  expect(trouble(third.handle)).toBe('read_only');
});

it('does not begin with a board that nobody waits for any more', async () => {
  const id = await owner.board();
  const token = await owner.share(id, 'edit');
  net.delay = 50;
  const left = new AbortController();
  const opening = attachSync(createEditor(), { boardId: id, shareToken: token, signal: left.signal });
  setTimeout(() => left.abort(), 20);
  await expect(opening).rejects.toMatchObject({ name: 'AbortError' });
  const asked = net.asked.length;
  await new Promise((resolve) => setTimeout(resolve, 200));
  expect(net.asked).toHaveLength(asked);
});

it('has everything on the server after a flush, also from a second window that does not send itself', async () => {
  net = openBrowser(owner);
  await refreshAccount();
  try {
    const id = await owner.board();
    await visit({ boardId: id });
    const second = await visit({ boardId: id });
    // Opening makes the first window ask the server once more. After that it is quiet.
    await new Promise((resolve) => setTimeout(resolve, 300));
    draw(second.editor, 's1');
    // A private board would wait 8 seconds, and a version saved now would lack the stroke.
    await second.handle.flush();
    expect((await owner.sync(id, {})).data.elements.map((el: { id: string }) => el.id)).toEqual(['s1']);
  } finally {
    for (const handle of open.splice(0)) await handle.detach();
    await forgetAccount();
  }
});

it('sends what a full board refused once more when somebody asks for it, because room may have come from elsewhere', async () => {
  const id = await owner.board();
  const token = await owner.share(id, 'edit');
  const { visitor } = net;
  const raw = visitor.raw.bind(visitor);
  let full = true;
  visitor.raw = async (method, path, body, headers) => {
    if (!full || !path.includes('/sync') || !body) return raw(method, path, body, headers);
    const asked = JSON.parse(new TextDecoder().decode(body as Uint8Array)) as SyncRequest;
    const rejected = (asked.elements ?? []).map(({ el }) => ({ id: el.id, code: 'limit' }));
    const res = await raw(method, path, new TextEncoder().encode(JSON.stringify({ ...asked, elements: asked.elements && [] })), headers);
    return Response.json({ ...((await res.json()) as object), rejected });
  };
  const { editor, handle } = await visit({ boardId: id, shareToken: token });
  draw(editor, 's1');
  await vi.waitUntil(() => trouble(handle) === 'full', 5000);

  full = false;
  await handle.flush();
  expect(trouble(handle)).toBeUndefined();
  expect((await owner.sync(id, {})).data.elements.map((el: { id: string }) => el.id)).toEqual(['s1']);
});
