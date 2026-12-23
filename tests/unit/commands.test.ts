import { describe, expect, it } from 'vitest';
import { COMMANDS, commandById, formatShortcut, offered, runnable } from '@/editor/commands';
import { readKey } from '@/editor/commands/shortcuts';
import type { EditorEnv } from '@/editor/env';
import { commandFor } from '@/editor/keyboard';
import { createEditor } from '@/editor/store';

const event = (key: string, code: string, mods: Partial<Record<'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey', boolean>> = {}) =>
  ({ key, code, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...mods }) as KeyboardEvent;

const idOf = (e: KeyboardEvent, mac = false) => {
  const pressed = readKey(e, mac);
  return pressed && commandFor(pressed)?.id;
};

describe('commands', () => {
  it('have ids of their own and names in both languages', () => {
    expect(new Set(COMMANDS.map((c) => c.id)).size).toBe(COMMANDS.length);
    for (const c of COMMANDS) {
      expect(c.title.ar, c.id).toMatch(/[؀-ۿ]/);
      expect(c.title.en, c.id).toMatch(/\S/);
    }
  });

  it('never share a shortcut', () => {
    const seen = new Map<string, string>();
    for (const c of COMMANDS) {
      for (const shortcut of c.shortcuts ?? []) {
        const { code, mod = false, shift = false, alt = false } = shortcut;
        const key = JSON.stringify([code, mod, shift, alt]);
        expect(seen.get(key), `${c.id} and ${seen.get(key)}`).toBeUndefined();
        seen.set(key, c.id);
      }
    }
  });

  it('that change the board are not for readers', () => {
    const editor = createEditor();
    editor.getState().set({ mode: 'view' });
    const env: EditorEnv = { boardId: 'b', role: 'view', lang: 'ar', user: null, duplicate: () => {} };
    const ids = COMMANDS.filter((c) => offered(c, editor, env)).map((c) => c.id);
    for (const id of ['fit-all', 'zoom-in', 'board-language', 'search', 'present', 'export', 'duplicate-board']) expect(ids).toContain(id);
    for (const id of ['tool-select', 'shape-rect', 'undo', 'delete', 'paste', 'rename', 'duplicate', 'group']) expect(ids).not.toContain(id);
  });

  it('that need a selection wait for one', () => {
    const editor = createEditor();
    const env: EditorEnv = { boardId: 'b', role: 'owner', lang: 'ar', user: null };
    expect(runnable(commandById('delete'), editor, env)).toBe(false);
    expect(runnable(commandById('tool-select'), editor, env)).toBe(true);
  });
});

describe('keys', () => {
  it('choose tools with a Latin keyboard', () => {
    expect(idOf(event('r', 'KeyR'))).toBe('shape-rect');
    expect(idOf(event('q', 'KeyQ'))).toBe('pen-reed');
    expect(idOf(event('L', 'KeyL', { shiftKey: true }))).toBe('board-language');
  });

  it('choose the same tools with an Arabic keyboard, by the place of the key', () => {
    expect(idOf(event('ق', 'KeyR'))).toBe('shape-rect');
    expect(idOf(event('ض', 'KeyQ'))).toBe('pen-reed');
    expect(idOf(event('ئ', 'KeyZ', { ctrlKey: true }))).toBe('undo');
  });

  it('follow the letters on AZERTY, where they stand in other places', () => {
    expect(idOf(event('a', 'KeyQ'))).toBe('line-flow');
    expect(idOf(event('z', 'KeyW', { ctrlKey: true }))).toBe('undo');
  });

  it('read the digits of AZERTY without Shift', () => {
    expect(idOf(event('&', 'Digit1'))).toBe('fit-all');
    expect(idOf(event('١', 'Digit1'))).toBe('fit-all');
  });

  it('open the help with a question mark, Latin or Arabic', () => {
    expect(idOf(event('?', 'Slash', { shiftKey: true }))).toBe('help');
    expect(idOf(event('؟', 'Slash', { shiftKey: true }))).toBe('help');
  });

  it('use the command key on a Mac', () => {
    expect(idOf(event('z', 'KeyZ', { metaKey: true }), true)).toBe('undo');
    expect(idOf(event('z', 'KeyZ', { ctrlKey: true }), true)).not.toBe('undo');
  });

  it('leave the shortcuts of the browser alone', () => {
    for (const e of [event('t', 'KeyT', { ctrlKey: true }), event('r', 'KeyR', { ctrlKey: true }), event('l', 'KeyL', { ctrlKey: true }), event('F5', 'F5')]) {
      expect(idOf(e)).toBeFalsy();
    }
  });
});

describe('formatShortcut', () => {
  it('writes keys the way the kit prints them', () => {
    expect(formatShortcut({ code: 'KeyZ', mod: true, shift: true })).toBe('Mod+Shift+Z');
    expect(formatShortcut({ code: 'KeyR' })).toBe('R');
  });

  it('adds the Arabic letter on the same key', () => {
    expect(formatShortcut({ code: 'KeyR' }, { arabic: true })).toBe('R / ق');
  });
});
