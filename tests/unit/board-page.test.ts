import { beforeEach, describe, expect, it, vi } from 'vitest';
import { bringBoard, isNewAccount, namesOf, welcomeBoards } from '@/board/guest-boards';
import { langOf, linkIn } from '@/board/link-lang';
import { refusalText } from '@/board/refusal';
import { restoreVersion } from '@/board/restore';
import { messageOf } from '@/board/TroubleBar';
import { forgetLangs, greetIn, rememberedLang, rememberLang } from '@/board/view-lang';
import type { Question } from '@/components';
import { contentBox } from '@/editor/actions';
import { createEditor, toScene, type Editor } from '@/editor/store';
import { openWell } from '@/editor/ui/shell/open-well';
import type { DocSettings } from '@/engine/types';
import { SETTINGS, shape } from './server-kit';

/* Everything around an open board: the language it is shown in, whose guest boards are, going back to a version. */

const device = vi.hoisted(() => ({
  drawn: [] as { id: string; title: string }[],
  account: { id: 'ann', name: 'سلمى' } as { id: string; name: string } | null,
  claims: new Map<string, { user: string } | null>(),
  moved: [] as string[],
  startedOver: [] as string[],
  questions: [] as Question[],
  answer: false,
  messages: [] as string[],
}));

vi.mock('@/components', () => ({
  confirmDialog: async (question: Question) => {
    device.questions.push(question);
    return device.answer;
  },
  toast: (message: string) => void device.messages.push(message),
}));
vi.mock('@/sync/boards', () => ({
  deviceBoards: async () => device.drawn,
  claimDeviceBoards: async () => {
    const all = [...device.claims.keys()];
    device.moved.push(...all);
    device.claims.clear();
    return all.length;
  },
}));
vi.mock('@/sync/account', async (original) => ({
  ...(await original<typeof import('@/sync/account')>()),
  accountState: () => ({ account: device.account, expired: false }),
  refreshAccount: async () => ({ account: device.account, expired: false }),
}));
vi.mock('@/sync/idb', async (original) => ({
  ...(await original<typeof import('@/sync/idb')>()),
  getBoard: async (key: string) => (device.claims.has(key) ? { key, claim: device.claims.get(key) } : undefined),
  DeviceVault: class {
    constructor(readonly key: string) {}
    async resendFiles() {
      device.startedOver.push(this.key);
    }
    async update(_need: string, work: (slice: unknown) => void) {
      work({ setBoard: ({ claim }: { claim?: { user: string } }) => claim && device.claims.set(this.key, claim), els: new Map(), setPending() {} });
    }
  },
}));
vi.mock('@/sync/upload', () => ({
  resumeMove: async () => {
    for (const [key, claim] of device.claims) {
      if (claim?.user !== device.account?.id) continue;
      device.claims.delete(key);
      device.moved.push(key);
    }
  },
}));

beforeEach(() => {
  const stored = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => void stored.set(key, value),
    removeItem: (key: string) => void stored.delete(key),
  });
  Object.assign(device, { drawn: [], account: { id: 'ann', name: 'سلمى' }, claims: new Map(), moved: [], startedOver: [], questions: [], answer: false, messages: [] });
});

describe('the language of a link', () => {
  it('is one of the two, or none', () => {
    expect(['ar', 'en', 'fr', '', undefined, ['en', 'ar']].map(langOf)).toEqual(['ar', 'en', undefined, undefined, undefined, undefined]);
  });

  it('is only written into the address when somebody chose it', () => {
    expect(linkIn('https://example.com/s/abc', undefined)).toBe('https://example.com/s/abc');
    expect(linkIn('https://example.com/s/abc', 'en')).toBe('https://example.com/s/abc?lang=en');
  });
});

describe('the language a board is shown in', () => {
  const shown = (viewLang: 'ar' | 'en') => ({ viewLang, settings: SETTINGS });

  it('is remembered for each board until it is the board’s own again', () => {
    rememberLang('one', shown('en'));
    rememberLang('two', shown('ar'));
    expect([rememberedLang('one'), rememberedLang('two')]).toEqual(['en', undefined]);
    rememberLang('three', shown('en'));
    rememberLang('one', shown('ar'));
    expect([rememberedLang('one'), rememberedLang('three')]).toEqual([undefined, 'en']);
    forgetLangs();
    expect(rememberedLang('three')).toBeUndefined();
  });

  it('is the board’s own when the storage is damaged or blocked', () => {
    localStorage.setItem('board-langs', '{"one":"fr"');
    expect(rememberedLang('one')).toBeUndefined();
    localStorage.setItem('board-langs', '{"one":"fr"}');
    expect(rememberedLang('one')).toBeUndefined();
    vi.stubGlobal('localStorage', undefined);
    rememberLang('one', shown('en'));
    expect(rememberedLang('one')).toBeUndefined();
  });

  it('has to be set before the editor is on the page, or the drawing stays out of view', () => {
    vi.stubGlobal('window', new EventTarget());
    const drawn = createEditor();
    drawn.getState().put([{ ...shape('a'), x: 4000, y: 3000 }]);
    const inView = (...steps: ((editor: Editor) => void)[]) => {
      const editor = createEditor(toScene(drawn.getState()), { viewLang: 'ar' });
      for (const step of steps) step(editor);
      editor.getState().set({ viewport: { w: 800, h: 480 } });
      const { camera: c } = editor.getState();
      const b = contentBox(editor)!;
      return b.x > c.x && b.x + b.w < c.x + 800 / c.z && b.y > c.y && b.y + b.h < c.y + 480 / c.z;
    };
    const turn = (editor: Editor) => editor.getState().setViewLang('en');
    // useBoard does the first. The second is how an embedded board in English came up empty.
    expect(inView(turn, openWell)).toBe(true);
    expect(inView(openWell, turn)).toBe(false);
  });

  it('takes the interface along only for people who are new here', async () => {
    const chosen = () => localStorage.getItem('lang');
    await greetIn('en');
    expect(chosen()).toBeNull();
    device.account = null;
    device.drawn = [{ id: 'a', title: '' }];
    await greetIn('en');
    expect(chosen()).toBeNull();
    device.drawn = [];
    await greetIn('ar');
    expect(chosen()).toBeNull();
    await greetIn('en');
    expect(chosen()).toBe('en');
    localStorage.setItem('lang', 'ar');
    await greetIn('en');
    expect(chosen()).toBe('ar');
  });
});

describe('guest boards after signing in', () => {
  const i18n = { lang: 'ar' as const, t: (ar: string) => ar };
  const draw = (...titles: string[]) => {
    device.drawn = titles.map((title, i) => ({ id: `b${i + 1}`, title }));
    device.claims = new Map(device.drawn.map(({ id }) => [`device/${id}`, null]));
  };

  it('come along with a new account without a question', async () => {
    draw('خطة السفر', 'ملاحظات');
    await welcomeBoards(i18n, { isNew: true });
    expect(device.questions).toEqual([]);
    expect(device.moved).toEqual(['device/b1', 'device/b2']);
    expect(device.messages).toEqual(['نقلنا لوحتين إلى حسابك']);
  });

  it('stay where they are when somebody else has signed in', async () => {
    draw('خطة السفر', 'ملاحظات');
    await welcomeBoards(i18n, { isNew: false });
    expect(device.questions).toHaveLength(1);
    expect(device.questions[0].title).toBe('هل هذه اللوحات لك؟');
    expect(device.questions[0].text).toContain('خطة السفر');
    expect(device.questions[0].text).toContain('ملاحظات');
    expect(device.moved).toEqual([]);
    expect(device.messages).toEqual([]);
  });

  it('move after a yes', async () => {
    draw('خطة السفر', 'ملاحظات');
    device.answer = true;
    await welcomeBoards(i18n, { isNew: false });
    expect(device.moved).toEqual(['device/b1', 'device/b2']);
  });

  it('the board somebody signed in from moves by itself, and only the others are asked about', async () => {
    draw('خطة السفر', 'ملاحظات');
    await welcomeBoards(i18n, { isNew: false, meant: 'b1' });
    expect(device.moved).toEqual(['device/b1']);
    expect(device.questions.map((q) => q.title)).toEqual(['هل هذه اللوحة لك؟']);
    expect(device.questions[0].text).not.toContain('خطة السفر');
    expect(device.messages).toEqual(['نقلنا لوحة واحدة إلى حسابك']);
  });

  it('are not asked about when there are none', async () => {
    await welcomeBoards(i18n, { isNew: false, meant: 'gone' });
    expect([device.questions, device.moved, device.messages]).toEqual([[], [], []]);
  });

  it('a board that was on its way to another account starts over', async () => {
    device.claims.set('device/b1', { user: 'bob' });
    expect(await bringBoard('b1')).toBe(true);
    expect(device.startedOver).toEqual(['device/b1']);
    device.claims.set('device/b2', { user: 'ann' });
    expect(await bringBoard('b2')).toBe(true);
    expect(device.startedOver).toEqual(['device/b1']);
    device.account = null;
    device.claims.set('device/b3', null);
    expect(await bringBoard('b3')).toBe(false);
  });

  it('are named one by one while that can be read', () => {
    const plain = (titles: string[], lang: 'ar' | 'en') => namesOf(titles, lang).replace(/[\u2068\u2069]/g, '');
    expect(plain(['خطة'], 'ar')).toBe('«خطة»');
    expect(plain(['خطة', 'Trip', '', ' '], 'ar')).toBe('«خطة»، «Trip» ولوحتان بلا عنوان');
    expect(plain(['a', 'b', 'c', 'd', 'e', 'f'], 'en')).toBe('“a”, “b”, “c”, “d” and 2 more');
    expect(plain(['', ''], 'en')).toBe('2 untitled boards');
  });

  it('an account is new when it was made together with the session', () => {
    const at = (user: string, session: string) => isNewAccount({ user: { createdAt: user }, session: { createdAt: new Date(session) } });
    expect(at('2030-01-01T10:00:00Z', '2030-01-01T10:00:01Z')).toBe(true);
    expect(at('2030-01-01T10:00:00Z', '2030-01-02T10:00:00Z')).toBe(false);
  });
});

describe('going back to an older version', () => {
  const NOW_SETTINGS: DocSettings = { ...SETTINGS, paper: 'plain', statusNames: {} };
  const old: DocSettings = { ...SETTINGS, paper: 'grid', statusNames: { done: { ar: 'مُنجز', en: 'Finished' } } };
  const open = () => createEditor({ format: 'freedraw', v: 1, title: '', settings: NOW_SETTINGS, elements: [shape('a')], files: {} });

  it('brings back the paper and the names of the statuses, and takes them back again', () => {
    const editor = open();
    const back = restoreVersion(editor, { title: '', elements: [shape('a'), shape('b')], settings: old });
    expect(editor.getState().settings).toEqual(old);
    expect(editor.getState().base.b).toBeDefined();
    back();
    expect(editor.getState().settings).toEqual(NOW_SETTINGS);
    expect(editor.getState().base.b.deleted).toBe(true);
  });

  it('undoes nothing else when only the paper was different', () => {
    const editor = open();
    editor.getState().patch(['a'], { x: 77 });
    const { a } = editor.getState().base;
    restoreVersion(editor, { title: '', elements: [a], settings: old })();
    expect(editor.getState().base.a).toBe(a);
    expect(editor.getState().settings.paper).toBe('plain');
  });
});

describe('messages about a board', () => {
  it('never say “your account” about somebody else’s board', () => {
    const text = (place: 'link' | 'account') => messageOf({ kind: 'storage', alone: false }, { place, role: 'edit' })!.text.join(' ');
    expect(text('account')).toMatch(/حسابك.*your account/);
    expect(text('link')).not.toMatch(/حسابك|your account/);
  });

  it('say what to do when the named versions are used up', () => {
    expect(refusalText({ status: 413, code: 'limit' }, 'ar')).toContain('يحذف');
    expect(refusalText({ status: 413, code: 'limit' }, 'en')).toContain('delete');
  });
});
