import { crc32, inflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { newBoardFor } from '@/board/new-board';
import { restoreVersion } from '@/board/restore';
import { createEditor, els } from '@/editor/store';
import { normalizeSearch } from '@/engine/text';
import type { El, ShapeEl } from '@/engine/types';
import { loadScene, select } from '@/sync/boards';
import { copyTitle } from '@/sync/copy-title';
import { EMPTY_LIST, withMeta, type ListState } from '@/sync/list';
import type { StoredBoard } from '@/sync/slice';
import type { DrawingMeta } from '@/sync/types';
import { zip } from '@/sync/zip';
import { SETTINGS, shape } from './server-kit';
import { storedBoard } from './sync-world';

const NOW = 1_800_000_000_000;
const board = (id: string, change: Partial<StoredBoard> = {}) => storedBoard(id, 'user:1', { updatedAt: NOW, since: 5, ...change });
const list = (boards: StoredBoard[], change: Partial<ListState> = {}): ListState => ({ ...EMPTY_LIST, ready: true, server: 'ok', boards, ...change });
const ids = (state: ListState, view: 'all' | 'starred' | 'trash' = 'all', q = '') => select(state, { view, q }).map((b) => b.id);

describe('the list of boards', () => {
  const boards = [
    board('old', { updatedAt: NOW - 5000, starred: true }),
    board('new'),
    board('thrown', { trashedAt: NOW, starred: true }),
  ];

  it('shows the newest change first and keeps the trash apart', () => {
    expect(ids(list(boards))).toEqual(['new', 'old']);
    expect(ids(list(boards), 'starred')).toEqual(['old']);
    expect(ids(list(boards), 'trash')).toEqual(['thrown']);
  });

  it('counts a change made on another device', () => {
    const listed = { rev: 9, count: 12, updatedAt: NOW + 1000 };
    const state = list([...boards, board('elsewhere', { updatedAt: NOW - 9000, count: 3, listed })]);
    expect(select(state, { view: 'all', q: '' })[0]).toMatchObject({ id: 'elsewhere', count: 12, updatedAt: NOW + 1000 });
  });

  it('finds words however they are spelt, in titles and in drawings', () => {
    const state = list([board('a', { title: 'خُطّة الإطلاق' }), board('b', { title: 'أفكار' })], {
      texts: new Map([['user:1/b', normalizeSearch('حجز القاعة ٢٠٢٧')]]),
    });
    expect(ids(state, 'all', 'خطه الاطلاق')).toEqual(['a']);
    expect(ids(state, 'all', 'القاعه 2027')).toEqual(['b']);
    // The words may be spread over title and drawing, but none may be missing.
    expect(ids(state, 'all', 'افكار حجز')).toEqual(['b']);
    expect(ids(state, 'all', 'افكار سفر')).toEqual([]);
  });

  it('shows what only the server found, for this search and no other', () => {
    const state = list([board('a', { since: 0 })], { found: { q: 'قاعة', ids: new Set(['a']) } });
    expect(ids(state, 'all', 'قاعة')).toEqual(['a']);
    expect(ids(state, 'all', 'قاع')).toEqual([]);
  });

  it('marks boards the account does not have completely, but no guest boards', () => {
    const pending = (b: StoredBoard) => select(list([b]), { view: 'all', q: '' })[0].pending;
    expect(pending(board('a'))).toBe(false);
    expect(pending(board('a', { unsent: 2 }))).toBe(true);
    expect(pending(board('a', { titleBase: 'قديم' }))).toBe(true);
    expect(pending(board('a', { todo: { starred: true } }))).toBe(true);
    expect(pending({ ...board('a', { remote: false }), scope: 'device', key: 'device/a' })).toBe(false);
  });

  it('prefers the picture of this device until somebody else sends a later one', () => {
    const thumb = (thumbRev: number, rev: number | null, count = 1) =>
      select(list([board('a', { thumbRev, count })], { pictures: new Map([['user:1/a', { url: 'blob:here', rev }]]) }), { view: 'all', q: '' })[0].thumb;
    expect(thumb(0, null)).toBe('blob:here');
    expect(thumb(7, null)).toBe('blob:here');
    expect(thumb(7, 7)).toBe('blob:here');
    expect(thumb(9, 7)).toBe('/api/drawings/a/thumb?v=9');
    // The last picture of an emptied board shows what was deleted.
    expect(thumb(7, 7, 0)).toBeNull();
    expect(thumb(9, 7, 0)).toBeNull();
  });
});

describe("the server's list", () => {
  const meta: DrawingMeta = {
    id: 'a', title: 'من الخادم', count: 4, rev: 8, updatedAt: NOW, createdAt: NOW - 50, starred: false, trashedAt: null,
    shareMode: 'view', shareToken: 'token', thumbRev: 6,
  };

  it('is taken over', () => {
    expect(withMeta(board('a', { starred: true, trashedAt: 1 }), meta)).toMatchObject({
      title: 'من الخادم', starred: false, trashedAt: null, shareMode: 'view', shareToken: 'token', listed: { rev: 8, count: 4 },
      // Nothing was received yet, so the next exchange still asks from here.
      since: 5,
    });
  });

  it('does not undo what was changed here and not sent yet', () => {
    const mine = board('a', { title: 'اسمي', titleBase: 'قديم', starred: true, trashedAt: 9, todo: { starred: true, trashed: true } });
    expect(withMeta(mine, meta)).toMatchObject({ title: 'اسمي', titleBase: 'قديم', starred: true, trashedAt: 9 });
  });
});

it('names a copy in the language of the title', () => {
  expect(copyTitle('خطة')).toBe('خطة (نسخة)');
  expect(copyTitle('Plan')).toBe('Plan (copy)');
  expect(copyTitle('')).toBe('');
});

it('writes ZIP files that others can read', async () => {
  const text = (s: string) => new TextEncoder().encode(s);
  const files = [
    { name: 'خطة الإطلاق.freedraw', data: text('{"a":1}'.repeat(300)), at: new Date(2026, 11, 23, 14, 30, 8) },
    { name: 'فارغ.freedraw', data: text(''), at: new Date(1970, 0, 1) },
  ];
  const bytes = Buffer.from(await (await zip(files)).arrayBuffer());
  const end = bytes.length - 22;
  expect(bytes.readUInt32LE(end)).toBe(0x06054b50);
  expect(bytes.readUInt16LE(end + 10)).toBe(files.length);
  let at = bytes.readUInt32LE(end + 16);
  expect(at + bytes.readUInt32LE(end + 12)).toBe(end);
  for (const file of files) {
    expect(bytes.readUInt32LE(at)).toBe(0x02014b50);
    const [packed, size, label] = [bytes.readUInt32LE(at + 20), bytes.readUInt32LE(at + 24), bytes.readUInt16LE(at + 28)];
    const local = bytes.readUInt32LE(at + 42);
    expect(bytes.toString('utf8', at + 46, at + 46 + label)).toBe(file.name);
    expect(bytes.readUInt32LE(local)).toBe(0x04034b50);
    expect(bytes.toString('utf8', local + 30, local + 30 + label)).toBe(file.name);
    const data = inflateRawSync(bytes.subarray(local + 30 + label, local + 30 + label + packed));
    expect(data.equals(Buffer.from(file.data))).toBe(true);
    expect(size).toBe(file.data.length);
    expect(bytes.readUInt32LE(at + 16)).toBe(crc32(file.data));
    const date = bytes.readUInt16LE(at + 14);
    expect((date >> 9) + 1980).toBe(Math.max(1980, file.at.getFullYear()));
    at += 46 + label;
  }
  expect(at).toBe(end);
});

describe('going back to an older version', () => {
  const words = (editor: ReturnType<typeof createEditor>) =>
    Object.fromEntries(els(editor.getState()).map((el) => [el.id, (el as ShapeEl).title.ar]));
  const old: El[] = [shape('kept'), shape('changed', { title: { ar: 'قبل', en: '' } }), shape('removed', { title: { ar: 'محذوف', en: '' } })];

  function later() {
    const editor = createEditor({ format: 'freedraw', v: 1, title: '', settings: SETTINGS, elements: old, files: {} });
    const s = editor.getState();
    s.patch(['changed'], { title: { ar: 'بعد', en: '' } } as Partial<El>);
    s.remove(['removed']);
    s.put([shape('added', { title: { ar: 'جديد', en: '' } })]);
    return editor;
  }

  it('changes only what is different, in one step that can be undone', () => {
    const editor = later();
    const before = words(editor);
    const { kept } = editor.getState().base;
    restoreVersion(editor, { title: '', elements: old, settings: SETTINGS });
    expect(words(editor)).toEqual({ kept: 'مربّع', changed: 'قبل', removed: 'محذوف' });
    expect(editor.getState().base.kept).toBe(kept);
    // Newer than anything others have, or their copies would win.
    expect(editor.getState().base.removed.version).toBeGreaterThan(1);
    editor.getState().undo();
    expect(words(editor)).toEqual(before);
  });

  it('puts elements where they were, also when the board shows its other language', () => {
    const editor = later();
    editor.setState({ viewLang: 'en' });
    restoreVersion(editor, { title: '', elements: old, settings: SETTINGS });
    expect(editor.getState().base.removed).toMatchObject({ x: 10, deleted: false });
    expect(editor.getState().base.changed).toMatchObject({ x: 10 });
  });
});

describe('/new', () => {
  it('makes one board even when it is asked twice, and still works without storage', async () => {
    const [a, b] = await Promise.all([newBoardFor('?template=kanban', 'ar'), newBoardFor('?template=kanban', 'ar')]);
    expect(a).toEqual(b);
    expect(a.unknown).toBe(false);
    const scene = await loadScene(a.id);
    expect(scene).toMatchObject({ title: 'لوحة المهام', settings: { baseLang: 'ar' } });
  });

  it('lays a template out for the language it is made in', async () => {
    const ar = (await loadScene((await newBoardFor('?template=kanban', 'ar')).id))!;
    const en = (await loadScene((await newBoardFor('?template=kanban&lang=en', 'ar')).id))!;
    expect(en).toMatchObject({ title: 'Task board', settings: { baseLang: 'en' } });
    const first = (scene: typeof ar) => scene.elements.find((el) => el.type === 'shape')!;
    expect(first(en).x).toBeCloseTo(-first(ar).x - first(ar).w);
  });

  it('gives an empty board for a template nobody knows, and says so', async () => {
    const { id, unknown } = await newBoardFor('?template=nothing', 'en');
    expect(unknown).toBe(true);
    expect(await loadScene(id)).toMatchObject({ elements: [], settings: { baseLang: 'en' } });
  });
});
