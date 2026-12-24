import { mirrorEl } from '@/engine/mirror';
import type { Lang, Scene } from '@/engine/types';

/** The same drawing as somebody who reads the other language would have made it. */
export const inLang = (scene: Scene, lang: Lang): Scene =>
  scene.settings.baseLang === lang
    ? scene
    : { ...scene, settings: { ...scene.settings, baseLang: lang }, elements: scene.elements.map((el) => mirrorEl(el)) };
