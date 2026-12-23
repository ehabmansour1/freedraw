import type { El, FileData } from '@/engine/types';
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

/** Sends every picture the server does not have. Returns what stopped it, or null when all are there. */
export async function sendPictures(vault: Vault, at: Address): Promise<Refusal | null> {
  for (const id of await vault.uploads()) {
    const [file] = await vault.files([id]);
    if (file) {
      const bytes = fromBase64(file.dataUrl.slice(file.dataUrl.indexOf(',') + 1));
      const answer = await api('PUT', `${boardPath(at)}/files/${id}`, { bytes, token: at.token });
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

/** Pictures of something that is only looked at, like an older version. */
export async function fetchPictures(at: Address, ids: string[]): Promise<Record<string, FileData>> {
  const files = await Promise.all(ids.map((id) => fetchPicture(at, id)));
  return Object.fromEntries(files.flatMap((file) => (file ? [[file.id, file]] : [])));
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
