/** What another app handed over through "share", stored by receive() in public/sw.js. */
export interface Shared {
  title: string;
  text: string;
  url: string;
  files: File[];
}

const CACHE = 'shared';

/** null when nothing arrived. Stays until clearShared(), so a failed attempt can be repeated. */
export async function readShared(): Promise<Shared | null> {
  if (!('caches' in window)) return null;
  const cache = await caches.open(CACHE);
  const note = await cache.match('/shared');
  if (!note) return null;
  const { files, ...words } = (await note.json()) as Omit<Shared, 'files'> & { files: string[] };
  const read = files.map(async (name, i) => {
    const body = await (await cache.match(`/shared/${i}`))?.blob();
    return body ? [new File([body], name, { type: body.type })] : [];
  });
  return { ...words, files: (await Promise.all(read)).flat() };
}

export const clearShared = () => caches.delete(CACHE);
