import { sceneToSvg } from '@/engine/svg';
import { loadFonts } from '@/engine/text';
import type { Scene } from '@/engine/types';
import { deflate, fromBase64, fromUtf8, inflate, toBase64, utf8 } from './binary';
import type { ExportOptions } from './options';
import { MAX_UNPACKED } from './png';
import { subset, titleIn } from './view';

/** SVG pictures with their fonts and, as metadata, the board itself. */

const ID = 'freedraw';

export async function exportSvg(scene: Scene, o: ExportOptions): Promise<Blob> {
  const part = subset(scene, o.ids);
  await loadFonts();
  const svg = await sceneToSvg({ ...part, title: titleIn(scene, o.lang) }, {
    lang: o.lang, theme: o.theme, box: o.box, paper: o.paper ?? undefined, background: o.paper !== null, fonts: 'embed',
  });
  // Compressed and in base64, so nothing in it can be read as markup.
  const board = toBase64(await deflate([utf8(JSON.stringify(part))]));
  const at = svg.indexOf('</title>') + '</title>'.length;
  return new Blob([svg.slice(0, at), `<metadata id="${ID}">${board}</metadata>`, svg.slice(at)], { type: 'image/svg+xml' });
}

/** Text of the board inside an SVG file, or null when there is none. */
export async function boardInSvg(svg: string): Promise<string | null> {
  const found = new RegExp(`<metadata id="${ID}">([A-Za-z0-9+/=\\s]+)</metadata>`).exec(svg);
  return found && fromUtf8(await inflate(fromBase64(found[1]), MAX_UNPACKED));
}
