import type { Scene } from '@/engine/types';
import type { ExportOptions } from './options';
import { exportPng } from './png';
import { subset, titleIn } from './view';

/** Everything that hands a finished file to the person or to another app. */

const TYPES: Record<string, string> = {
  'application/x-freedraw+json': 'freedraw',
  'image/png': 'png',
  'image/svg+xml': 'svg',
  'application/pdf': 'pdf',
  'text/html': 'html',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'image/webp': 'webp',
  'image/jpeg': 'jpg',
  'application/json': 'json',
  'application/zip': 'zip',
};

const RESERVED = /^(?:con|prn|aux|nul|com\d|lpt\d)$/i;

/**
 * A file name that every system accepts and that keeps its Arabic letters.
 * Marks that change the reading direction are removed, because they can make
 * the end of a name look like another file type.
 */
export function fileName(title: string, type: string): string {
  const clean = title
    .normalize('NFC')
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, '')
    .replace(/[\u0000-\u001F\u007F-\u009F\u2028\u2029\\/:*?"<>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s.]+|[\s.]+$/g, '');
  // Whole letters only, and short enough for file systems that count two bytes per Arabic letter.
  const short = Array.from(clean).slice(0, 80).join('').trim();
  const name = !short || RESERVED.test(short) ? 'freedraw' : short;
  const ending = TYPES[type.split(';')[0]];
  return ending ? `${name}.${ending}` : name;
}

/** Saves a file. The name is made safe and gets the right ending by itself. */
export function download(blob: Blob, title: string) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = fileName(title, blob.type);
  document.body.append(link);
  link.click();
  link.remove();
  // Later, because some browsers read the address only after the click has ended.
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

/** The board as a .freedraw file that can be opened again. */
export function exportFile(scene: Scene, o: Pick<ExportOptions, 'ids'> = {}): Blob {
  return new Blob([JSON.stringify(subset(scene, o.ids))], { type: 'application/x-freedraw+json' });
}

/**
 * Copies the picture. Call it straight from the click, without awaiting
 * anything first: Safari only opens the clipboard for the click itself and
 * therefore gets a promise of the picture.
 */
export function copyPng(scene: Scene, o: ExportOptions): Promise<void> {
  return navigator.clipboard.write([new ClipboardItem({ 'image/png': exportPng(scene, o) })]);
}

/** Opens the share sheet of the device with the picture, or saves the picture where there is none. */
export async function shareImage(scene: Scene, o: ExportOptions): Promise<'shared' | 'cancelled' | 'downloaded'> {
  const title = titleIn(scene, o.lang);
  const blob = await exportPng(scene, o);
  const files = [new File([blob], fileName(title, blob.type), { type: blob.type })];
  if (navigator.canShare?.({ files })) {
    try {
      await navigator.share({ files, title });
      return 'shared';
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled';
      // The browser forgot the click while the picture was being made: saving still works.
    }
  }
  download(blob, title);
  return 'downloaded';
}
