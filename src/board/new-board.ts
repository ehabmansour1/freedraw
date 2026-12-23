import { mirrorEl } from '@/engine/mirror';
import type { Lang, Scene } from '@/engine/types';
import { createBoard } from '@/sync/boards';

/** The same drawing as somebody who reads the other language would have made it. */
const inLang = (scene: Scene, lang: Lang): Scene =>
  scene.settings.baseLang === lang
    ? scene
    : { ...scene, settings: { ...scene.settings, baseLang: lang }, elements: scene.elements.map((el) => mirrorEl(el)) };

async function make(query: URLSearchParams, pageLang: Lang): Promise<{ id: string; unknown: boolean }> {
  const asked = query.get('lang');
  const lang = asked === 'ar' || asked === 'en' ? asked : pageLang;
  const wanted = query.get('template');
  if (!wanted) return { id: await createBoard({ lang }), unknown: false };
  const { TEMPLATES } = await import('@/templates');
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
