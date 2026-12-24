import { createElement, type ComponentProps, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MenuItem } from '@/components';
import { messages } from '@/components/toast';
import { makeEl } from '@/editor/actions';
import { commandById, runCommand, runnable } from '@/editor/commands';
import { EditorProvider } from '@/editor/context';
import type { EditorEnv } from '@/editor/env';
import { createEditor, getEl, type Editor, type Peer, type SaveStatus } from '@/editor/store';
import { note, shape, table, text, timeline } from '@/editor/ui/panels/shared/make';
import { FORMATS } from '@/editor/ui/panels/export/options';
import { onElements } from '@/editor/ui/shell/BoardMenu';
import { follow, placeOf, unfollow, useFollowing } from '@/editor/ui/shell/peer-follow';
import { saveText } from '@/editor/ui/shell/SaveState';
import { Peers } from '@/editor/ui/shell/Peers';
import { StyleRows } from '@/editor/ui/shell/StylePanel';
import { menuItems } from '@/editor/ui/shell/use-command';
import { bi } from '@/engine/theme';
import type { El, Lang, Scene } from '@/engine/types';
import { I18nProvider } from '@/i18n';

const ENV: EditorEnv = { boardId: 'b', role: 'owner', lang: 'ar', user: null };
const BOX = { x: 0, y: 0, w: 300, h: 120 };

function editorWith(list: El[], lang: Lang = 'ar'): Editor {
  const scene: Scene = { format: 'freedraw', v: 1, title: '', settings: { baseLang: lang, paper: 'dots', statusNames: {} }, elements: list, files: {} };
  return createEditor(scene, { selection: list.map((el) => el.id) });
}

/** What the first page load would show of a part of the interface. */
function render(part: ReactElement, editor: Editor, lang: Lang = 'ar'): string {
  const inside = createElement(EditorProvider, { editor, env: { ...ENV, lang } } as ComponentProps<typeof EditorProvider>, part);
  return renderToStaticMarkup(createElement(I18nProvider, { fixed: lang } as ComponentProps<typeof I18nProvider>, inside));
}

afterEach(() => vi.unstubAllGlobals());

describe('locked elements', () => {
  const labels = (items: MenuItem[]) => items.flatMap((it) => ('label' in it ? it : []));
  const menu = (editor: Editor) => {
    vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) });
    return labels(menuItems(onElements(editor.getState()), editor, ENV, 'ar', { hideDisabled: true }));
  };

  it('can be unlocked by that name, and are not offered to be cut', () => {
    const items = menu(editorWith([shape(BOX, { locked: true })]));
    const lock = items.find((it) => it.id === 'lock');
    expect(lock).toMatchObject({ label: 'فك القفل' });
    // A check mark beside "Unlock" would say that it is unlocked.
    expect(lock).toHaveProperty('checked', undefined);
    expect(items.map((it) => it.id)).not.toContain('cut');
  });

  it('are called to be locked while one of them is free', () => {
    const items = menu(editorWith([shape(BOX, { locked: true }), shape(BOX)]));
    expect(items.find((it) => it.id === 'lock')).toMatchObject({ label: 'قفل', checked: false });
    expect(items.map((it) => it.id)).toContain('cut');
  });
});

describe('underline', () => {
  it('is for texts, makes room for the line and comes off again', () => {
    const heading = text({ x: 0, y: 0 }, bi('منجز', 'Done'));
    const editor = editorWith([heading]);
    const command = commandById('underline');
    const now = () => getEl(editor.getState(), heading.id)!;
    expect(command.checked?.(editor, ENV)).toBe(false);
    expect(runCommand('underline', editor, ENV)).toBe(true);
    expect(now()).toMatchObject({ underline: true });
    expect(now().h).toBeGreaterThan(heading.h);
    expect(command.checked?.(editor, ENV)).toBe(true);
    runCommand('underline', editor, ENV);
    expect(now()).toMatchObject({ underline: false });
    editor.getState().undo();
    expect(now()).toMatchObject({ underline: true });
  });

  it('waits for a text that is not locked', () => {
    const locked = { ...text({ x: 0, y: 0 }, bi('منجز')), locked: true };
    for (const list of [[], [shape(BOX)], [locked]]) expect(runnable(commandById('underline'), editorWith(list), ENV)).toBe(false);
  });

  it('underlines all of them when only some are', () => {
    const list = [text({ x: 0, y: 0 }, bi('أ')), text({ x: 0, y: 90 }, bi('ب'), { underline: true })];
    const editor = editorWith(list);
    runCommand('underline', editor, ENV);
    expect(list.map((el) => getEl(editor.getState(), el.id))).toMatchObject([{ underline: true }, { underline: true }]);
  });
});

describe('style panel', () => {
  const html = (list: El[], board: Lang, lang: Lang) => render(createElement(StyleRows), editorWith(list, board), lang);
  const order = (page: string, words: string[]) => words.map((w) => page.indexOf(w)).map((at, i, all) => (at < 0 ? NaN : all.filter((b) => b < at).length));

  it('puts the button for the left side on the left, whatever the languages are', () => {
    const [left, centre, right] = ['>Left<', '>Centre<', '>Right<'];
    // An English page runs from left to right, an Arabic one from right to left.
    for (const board of ['ar', 'en'] as const) expect(order(html([shape(BOX)], board, 'en'), [left, centre, right]), board).toEqual([0, 1, 2]);
    for (const board of ['ar', 'en'] as const) expect(order(html([shape(BOX)], board, 'ar'), ['>إلى اليمين<', '>في الوسط<', '>إلى اليسار<']), board).toEqual([0, 1, 2]);
  });

  it('does the same for lining up several elements', () => {
    const names = ['"Align to the start"', '"Centre horizontally"', '"Align to the end"'];
    expect(order(html([shape(BOX), note(BOX)], 'en', 'en'), names)).toEqual([0, 1, 2]);
    expect(order(html([shape(BOX), note(BOX)], 'ar', 'en'), names)).toEqual([2, 1, 0]);
  });

  it('says which cell or milestone its buttons are for', () => {
    const cells = table(BOX, { cells: [[bi('أ'), bi('ب')], [bi('ج'), bi('د')]], cols: [150, 150], rows: [60, 60] });
    expect(html([cells], 'ar', 'ar')).toContain('الصف 2، العمود 2');
    const plan = timeline(BOX, { title: bi(), items: [{ id: 'a', title: bi('البداية', 'Start'), body: bi(), status: 'done' }, { id: 'b', title: bi(), body: bi(), status: 'ready' }] });
    expect(html([plan], 'ar', 'en')).toContain('2 of 2');
    expect(html([plan], 'ar', 'en')).toMatch(/aria-label="Ready" aria-pressed="true"/);
    expect(html([shape(BOX)], 'ar', 'en')).not.toContain('Row');
  });

  it('offers the underline for texts only', () => {
    const words = makeEl(createEditor(), 'text', BOX);
    expect(html([words], 'ar', 'ar')).toContain('aria-label="خط تحت النص"');
    expect(html([words, shape(BOX)], 'ar', 'ar')).not.toContain('خط تحت النص');
  });
});

describe('the save state of a board opened by a link', () => {
  it('never speaks of an account', () => {
    for (const status of ['saving', 'saved', 'error', 'offline'] as SaveStatus[]) {
      const [ar, en] = saveText(status, true).long;
      expect(ar, status).not.toContain('حساب');
      expect(en, status).not.toContain('account');
    }
    expect(saveText('saved', false).long[1]).toContain('your account');
  });

  it('answers Ctrl+S the same way', async () => {
    const editor = editorWith([]);
    editor.getState().set({ save: 'offline' });
    const answer = async (env: Partial<EditorEnv>) => {
      await commandById('save').run(editor, { ...ENV, ...env });
      return messages.get().toasts.at(-1)?.message;
    };
    expect(await answer({ shareToken: 'abc' })).toContain('اللوحة المشتركة');
    expect(await answer({ shareToken: 'abc', lang: 'en' })).not.toContain('account');
    expect(await answer({})).toContain('حسابك');
  });
});

describe('going along with somebody', () => {
  const peer = (o: Partial<Peer> = {}): Peer => ({ id: 'p', name: 'سلمى', color: '#1971c2', cursor: { x: 4000, y: 3000 }, selection: [], seen: 0, ...o });
  const start = (peers: Peer[]) => {
    // Without animation the camera arrives at once.
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    const editor = editorWith([]);
    editor.getState().set({ viewport: { w: 1000, h: 800 }, camera: { x: 0, y: 0, z: 1 }, peers });
    return editor;
  };
  const middle = (editor: Editor) => {
    const { camera: c, viewport: v } = editor.getState();
    return { x: c.x + v.w / 2 / c.z, y: c.y + v.h / 2 / c.z };
  };
  afterEach(unfollow);

  it('takes one press on their circle', () => {
    const page = render(createElement(Peers), createEditor(undefined, { peers: [peer(), peer({ id: 'q', name: 'يوسف علي' })] }));
    expect(page).toMatch(/<button[^>]*aria-label="متابعة سلمى" aria-pressed="false"/);
    expect(page).toMatch(/<button[^>]*aria-label="متابعة يوسف علي"/);
  });

  it('brings the pointer of a person to the middle, also on the mirrored board', () => {
    const editor = start([peer()]);
    expect(follow(editor, 'p')).toBe(true);
    expect(middle(editor)).toEqual({ x: 4000, y: 3000 });
    editor.getState().setViewLang('en');
    expect(placeOf(editor.getState(), 'p')).toEqual({ x: -4000, y: 3000 });
    expect(useFollowing.getState().id).toBe('p');
  });

  it('moves along when they leave the middle of the screen, and only then', () => {
    const editor = start([peer()]);
    follow(editor, 'p');
    editor.getState().set({ peers: [peer({ cursor: { x: 4100, y: 3050 } })] });
    expect(middle(editor)).toEqual({ x: 4000, y: 3000 });
    editor.getState().set({ peers: [peer({ cursor: { x: 6000, y: 100 } })] });
    expect(middle(editor)).toEqual({ x: 6000, y: 100 });
    // Their pointer left the board: the reader stays where they were.
    editor.getState().set({ peers: [peer({ cursor: null })] });
    expect(middle(editor)).toEqual({ x: 6000, y: 100 });
    expect(useFollowing.getState().id).toBe('p');
  });

  it('ends when the reader moves the board or the person leaves', () => {
    const editor = start([peer()]);
    follow(editor, 'p');
    editor.getState().setCamera({ x: 0, y: 0, z: 1 });
    expect(useFollowing.getState().id).toBeNull();
    editor.getState().set({ peers: [peer({ cursor: { x: 9000, y: 0 } })] });
    expect(editor.getState().camera).toEqual({ x: 0, y: 0, z: 1 });
    follow(editor, 'p');
    editor.getState().set({ peers: [] });
    expect(useFollowing.getState().id).toBeNull();
  });

  it('goes to the selection of somebody without a pointer, and comes closer from far away', () => {
    const el = shape({ x: 2000, y: 2000, w: 200, h: 100 });
    const editor = start([]);
    editor.getState().put([el]);
    editor.getState().set({ peers: [peer({ cursor: null, selection: [el.id] })], camera: { x: 0, y: 0, z: 0.1 } });
    follow(editor, 'p');
    expect(middle(editor)).toEqual({ x: 2100, y: 2050 });
    expect(editor.getState().camera.z).toBeGreaterThanOrEqual(0.5);
    editor.getState().set({ peers: [peer({ cursor: null })] });
    unfollow();
    expect(follow(editor, 'p')).toBe(false);
  });
});

describe('one name for one thing', () => {
  it('is what the commands and the panels they open are called', () => {
    expect(commandById('outline').title.ar).toBe('محتوى اللوحة…');
    expect(commandById('diagram').title.ar).toBe('مخطط من نص…');
    for (const { value, name } of FORMATS.filter((f) => f.value !== 'video')) {
      const { title } = commandById(`export-${value}`);
      expect(title.ar, value).toContain(name.ar);
      expect(title.en.toLowerCase(), value).toContain(name.en.toLowerCase());
    }
  });
});
