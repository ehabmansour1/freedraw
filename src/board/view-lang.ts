import type { EditorState } from '@/editor/store';
import type { Lang } from '@/engine/types';
import { setLang } from '@/i18n';
import { accountState } from '@/sync/account';
import { deviceBoards } from '@/sync/boards';
import { langOf } from './link-lang';

/** Board id → language it was last shown in on this device. Only boards that are not shown in their own. */
const KEY = 'board-langs';

function read(): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return value && typeof value === 'object' ? { ...value } : {};
  } catch {
    // Damaged or blocked storage: every board opens in its own language.
    return {};
  }
}

export const rememberedLang = (boardId: string): Lang | undefined => langOf(read()[boardId]);

export function rememberLang(boardId: string, { viewLang, settings }: Pick<EditorState, 'viewLang' | 'settings'>) {
  const { [boardId]: before, ...langs } = read();
  const now = viewLang === settings.baseLang ? undefined : viewLang;
  if (before === now) return;
  try {
    localStorage.setItem(KEY, JSON.stringify(now ? { ...langs, [boardId]: now } : langs));
  } catch {
    // Private mode: the choice lasts until the page closes.
  }
}

/** After signing out: which boards somebody had here is nobody's business. */
export function forgetLangs() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Nothing was stored either.
  }
}

const chosenBefore = () => {
  try {
    return localStorage.getItem('lang') !== null;
  } catch {
    return true;
  }
};

/**
 * Somebody who meets freedraw through a link in English wants its buttons in
 * English, too, like on the English home page. Whoever has chosen a language,
 * or draws here already, keeps the interface as it is.
 */
export async function greetIn(lang: Lang): Promise<void> {
  // Arabic is there without being chosen.
  if (lang === 'ar' || accountState().account || chosenBefore()) return;
  const drawn = await deviceBoards().catch(() => []);
  if (!drawn.length && !chosenBefore()) setLang(lang);
}
