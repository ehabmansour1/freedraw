import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { hasDarkAreas } from '@/app/boards/has-photo';
import { viewport } from '@/app/layout';
import manifest from '@/app/manifest';
import { detailOf } from '@/app/open/to-board';
import { inTurn, myTurn } from '@/components/turns';
import { ImportError } from '@/export/problem';
import { whatIsLeftOut } from '@/site/download-all';
import { DEVICE_ONLY, hideReminder, isDue, isHidden, noteReminder, recoveryKey } from '@/site/reminders';

vi.mock('@/app/fonts.css', () => ({}));
vi.mock('@/app/globals.css', () => ({}));

const source = (path: string) => readFileSync(path, 'utf8');

describe('download all', () => {
  const file = new Blob(['zip']);

  it('says nothing when everything is in the file', () => {
    expect(whatIsLeftOut({ file, missing: [], listKnown: true }, 'ar')).toBeNull();
  });

  it('names the boards that are not in it', () => {
    const says = whatIsLeftOut({ file, missing: ['خطة الشهر', ''], listKnown: true }, 'ar')!;
    expect(says).toContain('ناقص');
    expect(says).toContain('خطة الشهر');
    expect(says).toContain('لوحة بلا عنوان');
    expect(whatIsLeftOut({ file, missing: ['Plan'], listKnown: true }, 'en')).toMatch(/not complete.*Plan/);
  });

  it('counts the rest of a long list', () => {
    const says = whatIsLeftOut({ file, missing: Array.from({ length: 9 }, (_, i) => `B${i + 1}`), listKnown: true }, 'en')!;
    expect(says).toContain('B6');
    expect(says).not.toContain('B7');
    expect(says).toContain('3 boards more');
  });

  it('says when the server could not be asked, with and without a file', () => {
    expect(whatIsLeftOut({ file, missing: [], listKnown: false }, 'en')).toMatch(/other devices may be missing/);
    expect(whatIsLeftOut({ file: null, missing: [], listKnown: false }, 'en')).toMatch(/^Nothing was downloaded/);
    expect(whatIsLeftOut({ file: null, missing: [], listKnown: true }, 'en')).toBe('There are no boards to download.');
  });
});

describe('one piece of work at a time', () => {
  const idle: (() => void)[] = [];
  beforeEach(() => {
    idle.length = 0;
    vi.stubGlobal('requestIdleCallback', (fn: () => void) => idle.push(fn));
  });
  afterEach(() => vi.unstubAllGlobals());
  const rest = () => idle.shift()?.();

  it('does one thing per idle moment, in the order it was asked for', () => {
    const done: number[] = [];
    [1, 2, 3].forEach((n) => inTurn(() => done.push(n)));
    expect(done).toEqual([]);
    rest();
    expect(done).toEqual([1]);
    rest();
    rest();
    expect(done).toEqual([1, 2, 3]);
    expect(idle).toHaveLength(0);
  });

  it('forgets what was withdrawn and goes on after a failure', async () => {
    const done: string[] = [];
    inTurn(() => done.push('gone'))();
    inTurn(() => {
      throw new Error('broken');
    });
    const turn = myTurn().then(() => done.push('turn'));
    while (idle.length) {
      try {
        rest();
      } catch {
        // The work that failed.
      }
    }
    await turn;
    expect(done).toEqual(['turn']);
  });
});

describe('reminders above the boards', () => {
  let stored: Map<string, string>;
  beforeEach(() => {
    stored = new Map();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => void stored.set(key, value),
      removeItem: (key: string) => void stored.delete(key),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('are remembered for the next visit, for each account by itself', () => {
    noteReminder(recoveryKey('a'), true);
    expect([isDue(recoveryKey('a')), isDue(recoveryKey('b')), isDue(DEVICE_ONLY)]).toEqual([true, false, false]);
    noteReminder(recoveryKey('a'), false);
    expect(isDue(recoveryKey('a'))).toBe(false);
  });

  it('stay away once they were waved away', () => {
    hideReminder(recoveryKey('a'));
    noteReminder(recoveryKey('a'), true);
    expect([isHidden(recoveryKey('a')), isDue(recoveryKey('a'))]).toEqual([true, false]);
  });

  it('are only decided anew where the browser keeps nothing', () => {
    vi.stubGlobal('localStorage', undefined);
    expect(() => noteReminder(DEVICE_ONLY, true)).not.toThrow();
    expect(isDue(DEVICE_ONLY)).toBe(false);
  });
});

describe('pictures of boards on a dark desk', () => {
  const picture = (...parts: [share: number, grey: number][]) => parts.flatMap(([share, grey]) => Array.from({ length: share * 1000 }, () => [grey, grey, grey, 255]).flat());

  it('takes thin lines and pale fills for a drawing, and dark areas for a photo', () => {
    expect(hasDarkAreas(picture([0.94, 255], [0.05, 200], [0.01, 60]))).toBe(false);
    expect(hasDarkAreas(picture([0.7, 255], [0.2, 90], [0.1, 170]))).toBe(true);
  });
});

describe('phones', () => {
  it('hear about the keyboard, so that the board can move the text above it', () => {
    expect(viewport.interactiveWidget).toBe('resizes-visual');
    expect(source('src/components/Dialog.module.css')).not.toContain('keyboard-inset');
  });
});

describe('PDF files', () => {
  it('can be picked and shared wherever a file is opened', () => {
    const [{ accept }] = manifest().share_target!.params.files as { accept: string[] }[];
    expect(accept).toContain('.pdf');
    expect(/const FILES = '(.*)'/.exec(source('src/app/boards/BoardsPage.tsx'))![1].split(',')).toContain('.pdf');
    expect(/accept="(.*)"/.exec(source('src/app/open/OpenPage.tsx'))![1].split(',')).toContain('.pdf');
  });

  it('bring their own reason when they cannot be opened', () => {
    const reason = { ar: 'محمي', en: 'locked' };
    expect(detailOf(new ImportError('unsupported', reason))).toBe(reason);
    expect(detailOf(new ImportError('empty'))).toBeUndefined();
    expect(detailOf('?')).toBeUndefined();
  });
});

describe('words', () => {
  it('has one name for one thing', () => {
    expect(source('src/app/privacy/PrivacyPage.tsx')).not.toContain('رمز الاستعادة');
    expect(source('src/app/boards/use-board-actions.tsx')).not.toContain('لوحة بلا اسم');
  });

  it('says that an empty name shows the beginning of the address', () => {
    expect(source('src/app/login/SignForm.tsx')).toContain('أول بريدك');
    expect(source('src/app/privacy/PrivacyPage.tsx')).toContain('first part of your email');
  });
});
