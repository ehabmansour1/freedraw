import type { Scene } from '@/engine/types';
import { drawThumb } from '@/export/thumb';
import { api, type Refusal } from './api';
import { getThumb, putThumb } from './idb';
import { boardPath, type Address } from './pictures';
import type { StoredBoard } from './slice';
import type { DrawingMeta } from './types';

/** Draws the picture and keeps it on this device until sendThumb() takes it to the server. */
export async function storeThumb(key: string, scene: Scene): Promise<void> {
  const at = Date.now();
  const blob = await drawThumb(scene);
  if (blob) await putThumb(key, { mime: blob.type, bytes: await blob.arrayBuffer(), rev: null, at });
}

/** A page that is closed right after a stroke has no time to draw the picture of its board, or to send it. */
export async function thumbState({ key, count, updatedAt, thumbRev }: StoredBoard): Promise<'late' | 'unsent' | 'ok'> {
  if (!count) return 'ok';
  const thumb = await getThumb(key);
  if (thumb ? thumb.at < updatedAt : !thumbRev) return 'late';
  return thumb?.rev === null ? 'unsent' : 'ok';
}

/** Returns the new picture number, a refusal, or null when there was nothing to send. */
export async function sendThumb(key: string, at: Address): Promise<number | Refusal | null> {
  const thumb = await getThumb(key);
  if (!thumb || thumb.rev !== null) return null;
  const answer = await api<Pick<DrawingMeta, 'thumbRev'>>('PUT', `${boardPath(at)}/thumb`, { bytes: new Uint8Array(thumb.bytes), token: at.token });
  if (!answer.ok) return answer;
  const { thumbRev } = answer.data;
  await putThumb(key, { ...thumb, rev: thumbRev });
  return thumbRev;
}
