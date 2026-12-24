import type { El, FileData, Scene } from '@/engine/types';
import { fromBase64, toBase64 } from '@/export/binary';
import { api, request, type Refusal } from './api';
import type { Vault } from './vault';

/** Pictures travel on their own: they never change, and one of them is as heavy as a whole board. */

export interface Address {
  id: string;
  token?: string;
}
export const boardPath = ({ id }: Address) => `/api/drawings/${id}`;

/** The server will not take these however often they are sent. The board keeps showing them here. */
const HOPELESS = new Set([400, 413, 415]);

/**
 * Sends every picture the server does not have. Returns what stopped it, or
 * null when all were tried. `full` collects those a full board has no room for:
 * they go on waiting, and as long as they are in it they are not sent again.
 */
export async function sendPictures(vault: Vault, at: Address, full = new Set<string>()): Promise<Refusal | null> {
  for (const id of await vault.uploads()) {
    if (full.has(id)) continue;
    const [file] = await vault.files([id]);
    if (file) {
      const bytes = fromBase64(file.dataUrl.slice(file.dataUrl.indexOf(',') + 1));
      const answer = await api('PUT', `${boardPath(at)}/files/${id}`, { bytes, token: at.token });
      if (!answer.ok && answer.code === 'limit') {
        full.add(id);
        continue;
      }
      if (!answer.ok && !HOPELESS.has(answer.status)) return answer;
    }
    await vault.uploaded(id);
  }
  return null;
}

export const picturesIn = (els: Iterable<El>): string[] => [
  ...new Set([...els].flatMap((el) => (el.type === 'image' && !el.deleted ? [el.fileId] : []))),
];

const MIMES = new Set<string>(['image/webp', 'image/png', 'image/jpeg']);

/** null: it does not exist there (yet). undefined: no answer. */
async function fetchPicture(at: Address, id: string): Promise<FileData | null | undefined> {
  const res = await request('GET', `${boardPath(at)}/files/${id}`, { token: at.token });
  if (!res) return undefined;
  const mime = res.headers.get('Content-Type') ?? '';
  if (!res.ok || !MIMES.has(mime)) return null;
  try {
    const bytes = new Uint8Array(await res.arrayBuffer());
    const { width: w, height: h } = await createImageBitmap(new Blob([bytes], { type: mime }));
    return { id, mime: mime as FileData['mime'], w, h, dataUrl: `data:${mime};base64,${toBase64(bytes)}` };
  } catch {
    return undefined;
  }
}

/** On a slow line all of them at once would each run out of time. */
const AT_ONCE = 4;

/** Pictures of something that is only looked at, like an older version. Those that cannot be had are left out. */
export async function fetchPictures(at: Address, ids: string[]): Promise<Record<string, FileData>> {
  const found: Record<string, FileData> = {};
  const queue = [...ids];
  const fetchNext = async () => {
    for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
      const file = await fetchPicture(at, id);
      if (file) found[id] = file;
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, fetchNext));
  return found;
}

/** Completes a scene that is copied or exported before all its pictures have arrived. `missing`: how many cannot be had. */
export async function withAllPictures(scene: Scene, at: Address): Promise<{ scene: Scene; missing: number }> {
  const lacking = picturesIn(scene.elements).filter((id) => !scene.files[id]);
  if (!lacking.length) return { scene, missing: 0 };
  const found = await fetchPictures(at, lacking);
  return { scene: { ...scene, files: { ...scene.files, ...found } }, missing: lacking.length - Object.keys(found).length };
}

const FIRST_RETRY = 4_000;
const LAST_RETRY = 120_000;

/** Fetches what a board shows and this device lacks. A picture somebody is still uploading is asked for again later. */
export class PictureLoader {
  private readonly tries = new Map<string, { count: number; next: number }>();
  private busy = false;

  constructor(
    private readonly at: Address,
    private readonly show: (files: Record<string, FileData>) => void,
  ) {}

  async load(vault: Vault, wanted: string[]): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      const now = Date.now();
      for (const id of wanted) {
        const tried = this.tries.get(id);
        if (tried && now < tried.next) continue;
        const file = await fetchPicture(this.at, id);
        if (file === undefined) return;
        if (file) {
          this.tries.delete(id);
          this.show({ [id]: file });
          await vault.addFiles([file], false);
        } else {
          const count = (tried?.count ?? 0) + 1;
          this.tries.set(id, { count, next: Date.now() + Math.min(LAST_RETRY, FIRST_RETRY * 2 ** (count - 1)) });
        }
      }
    } finally {
      this.busy = false;
    }
  }
}
