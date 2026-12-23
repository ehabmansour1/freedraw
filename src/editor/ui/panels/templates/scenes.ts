import { mirrored } from '@/engine/mirror';
import type { El, Lang, Scene } from '@/engine/types';
import type { Template } from '@/templates';

const built = new Map<string, Promise<Scene | null>>();

/** The drawing of a template, made once. null when it could not be loaded, for example offline. */
export function sceneOf(template: Template): Promise<Scene | null> {
  let scene = built.get(template.id);
  if (!scene) {
    scene = template.build().catch(() => {
      // Next time it may work.
      built.delete(template.id);
      return null;
    });
    built.set(template.id, scene);
  }
  return scene;
}

/** Elements the way a reader of `lang` sees them. */
export const elsIn = (scene: Scene, lang: Lang): El[] => (scene.settings.baseLang === lang ? scene.elements : scene.elements.map(mirrored));
