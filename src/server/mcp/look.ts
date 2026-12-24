import { Raster, canvasBlob } from '@/export/raster';
import { loadImages, mirrorBox, subset, viewOf } from '@/export/view';
import { loadFonts, rareFontsIn } from '@/engine/text';
import { toScene } from '@/editor/store';
import { boundsOf, growBox } from '@/engine/geometry';
import type { Box, El, Lang, Scene, Theme } from '@/engine/types';
import { withPictures } from '../draw/pictures';
import type { Desk } from './desk';
import { Problem } from './problem';

/** Shows an AI app what a board looks like. */

export const sceneOn = (desk: Desk): Scene => toScene(desk.editor.getState());

/** Complains about ids that are not on the board: leaving them out silently would look like an empty place. */
export function knownItems(scene: Scene, ids: string[]): Map<string, El> {
  const byId = new Map(scene.elements.filter((el) => !el.deleted).map((el) => [el.id, el]));
  const missing = ids.filter((id) => !byId.has(id));
  if (missing.length) throw new Problem(`There is no item "${missing.slice(0, 5).join('", "')}" on this board. Read the board again for the ids; somebody may have deleted it.`);
  return byId;
}

/** The part of a board that these items take up, in the space of its own language. */
export function boxAround(scene: Scene, ids: string[]): Box {
  const byId = knownItems(scene, ids);
  return growBox(boundsOf(ids.map((id) => byId.get(id)!), (id) => byId.get(id))!, 48);
}

/** Models see a picture best when its longer side is about this long. */
const SIDE = 1_568;
const MOST_ZOOM = 2;

export interface Look {
  picture: { data: string; mimeType: string };
  width: number;
  height: number;
  /** What the picture shows, in the space of the board's own language. */
  area: Box;
}

export async function lookAt(boardId: string, scene: Scene, o: { lang?: Lang; theme?: Theme; area?: Box }): Promise<Look> {
  const lang = o.lang ?? scene.settings.baseLang;
  const own = lang === scene.settings.baseLang;
  const part = await withPictures(boardId, subset(scene));
  const [images] = await Promise.all([loadImages(part), loadFonts(rareFontsIn(part.elements))]);
  const box = o.area && (own ? o.area : mirrorBox(o.area));
  const view = viewOf(part, { lang, theme: o.theme ?? 'light', box });
  const raster = new Raster(view, images, Math.min(MOST_ZOOM, SIDE / Math.max(view.box.w, view.box.h)));
  try {
    const canvas = raster.whole();
    if (!canvas) throw new Problem('This part of the board is too long for one picture. Give a smaller "area".');
    const blob = await canvasBlob(canvas, 'image/jpeg', 0.85);
    return {
      picture: { data: Buffer.from(await blob.arrayBuffer()).toString('base64'), mimeType: 'image/jpeg' },
      width: raster.w,
      height: raster.h,
      area: own ? view.box : mirrorBox(view.box),
    };
  } finally {
    raster.free();
  }
}

