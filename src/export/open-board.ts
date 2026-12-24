import { measureEl } from '@/engine/render';
import { loadFonts } from '@/engine/text';
import type { El, FileData, Scene, TextEl } from '@/engine/types';
import { fromExcalidraw, isExcalidraw } from './excalidraw';
import { ImportError } from './problem';
import { parseScene } from './validate';

/** The content of a .freedraw or Excalidraw file as a board. How pictures are read is up to the browser or the server. */

/** Makes a picture small enough to be stored, or rejects. */
export type ReadPicture = (dataUrl: string) => Promise<FileData>;

/** Pictures of a board larger than this are made smaller, or the server would refuse them. Base64 adds a third. */
const MAX_DATA_URL = 1024 * 1024 * 1.37;

/** Reads pictures one by one: several large photos at once are too much for a phone. */
async function pictures(entries: [key: string, dataUrl: string][], read: ReadPicture): Promise<Map<string, FileData>> {
  const out = new Map<string, FileData>();
  for (const [key, dataUrl] of entries) {
    if (!dataUrl.startsWith('data:image/')) continue;
    try {
      out.set(key, await read(dataUrl));
    } catch {
      // A damaged picture leaves its place empty; the rest of the board is still worth opening.
    }
  }
  return out;
}

async function lighter(scene: Scene, read: ReadPicture): Promise<Scene> {
  const heavy = Object.values(scene.files).filter((f) => f.dataUrl.length > MAX_DATA_URL);
  if (!heavy.length) return scene;
  const small = await pictures(heavy.map((f) => [f.id, f.dataUrl]), read);
  const files = Object.fromEntries(Object.entries(scene.files).map(([id, f]) => [small.get(id)?.id ?? id, small.get(id) ?? f]));
  return { ...scene, files, elements: scene.elements.map((e) => (e.type === 'image' ? { ...e, fileId: small.get(e.fileId)?.id ?? e.fileId } : e)) };
}

/** Our fonts are wider or narrower than theirs, so boxes that follow their text are measured again. */
function resized(el: El): El {
  if (el.type !== 'text' || !el.autoWidth) return el;
  const { w, h } = measureEl(el, el.text.ar ? 'ar' : 'en');
  const rtl = !!el.text.ar;
  const right = el.align === 'center' ? 0.5 : (el.align === 'start') === rtl ? 1 : 0;
  return { ...el, x: el.x + (el.w - w) * right, w, h } satisfies TextEl;
}

async function fromTheirs(data: Record<string, unknown> & { elements: unknown[] }, read: ReadPicture): Promise<Scene | null> {
  const raw = typeof data.files === 'object' && data.files ? Object.entries(data.files as Record<string, { dataURL?: unknown }>) : [];
  const files = await pictures(raw.flatMap(([id, f]) => (typeof f?.dataURL === 'string' ? [[id, f.dataURL] as [string, string]] : [])), read);
  await loadFonts();
  const scene = fromExcalidraw(data, Object.fromEntries(files));
  return scene && { ...scene, elements: scene.elements.map(resized) };
}

/** Rejects with an ImportError. */
export async function openBoardData(data: unknown, read: ReadPicture): Promise<Scene> {
  if (typeof data === 'object' && data && 'format' in data && data.format === 'freedraw' && 'v' in data && typeof data.v === 'number' && data.v > 1) {
    throw new ImportError('newer');
  }
  const scene = isExcalidraw(data) ? await fromTheirs(data, read) : parseScene(data);
  if (!scene) throw new ImportError('unsupported');
  if (!scene.elements.length) throw new ImportError('empty');
  return lighter(scene, read);
}
