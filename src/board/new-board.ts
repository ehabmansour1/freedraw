import type { Lang } from '@/engine/types';
import { createBoard } from '@/sync/boards';
import { langOf } from './link-lang';

async function make(query: URLSearchParams, pageLang: Lang): Promise<{ id: string; unknown: boolean }> {
  const lang = langOf(query.get('lang')) ?? pageLang;
  const wanted = query.get('template');
  if (!wanted) return { id: await createBoard({ lang }), unknown: false };
  const [{ TEMPLATES }, { inLang }] = await Promise.all([import('@/templates'), import('@/templates/in-lang')]);
  const template = TEMPLATES.find((item) => item.id === wanted);
  if (!template) return { id: await createBoard({ lang }), unknown: true };
  const scene = inLang(await template.build(), lang);
  return { id: await createBoard({ title: template.name[lang], scene }), unknown: false };
}

let running: ReturnType<typeof make> | null = null;

/** Makes the board that /new?template=&lang= asks for. Called again before it is done, it is still one board. */
export function newBoardFor(search: string, pageLang: Lang): ReturnType<typeof make> {
  running ??= make(new URLSearchParams(search), pageLang).finally(() => (running = null));
  return running;
}
