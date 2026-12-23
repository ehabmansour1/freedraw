import { ImageCache } from '@/engine/canvas';
import type { FileData } from '@/engine/types';
import type { Editor } from '@/editor/store';

/** Decoded pictures for the small previews of the panels. */
export interface PreviewImages {
  cache: ImageCache;
  /** Told whenever one more picture is ready to be drawn. */
  onLoad(fn: () => void): () => void;
}

function make(file: (id: string) => FileData | undefined): PreviewImages {
  const listeners = new Set<() => void>();
  return {
    cache: new ImageCache(file, () => listeners.forEach((fn) => fn())),
    onLoad(fn) {
      listeners.add(fn);
      return () => void listeners.delete(fn);
    },
  };
}

const boards = new WeakMap<Editor, PreviewImages>();

/** Pictures of the open board, decoded once for all panels. */
export function boardImages(editor: Editor): PreviewImages {
  let images = boards.get(editor);
  if (!images) boards.set(editor, (images = make((id) => editor.getState().files[id])));
  return images;
}

const scenes = new WeakMap<Record<string, FileData>, PreviewImages>();

/** Pictures of a scene that is not open, such as a template. */
export function sceneImages(files: Record<string, FileData>): PreviewImages {
  let images = scenes.get(files);
  if (!images) scenes.set(files, (images = make((id) => files[id])));
  return images;
}
