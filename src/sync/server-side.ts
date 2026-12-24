import { accountState, DEVICE, keyOf, scopeOf, sessionEnded } from './account';
import { api, type Reply } from './api';
import { tell } from './channel';
import { getBoard, patchBoard } from './idb';
import type { DrawingMeta, ShareMode, ShareRequest, VersionContent, VersionMeta } from './types';

/** What only exists on the server: the link of a board and its history. Both need a connection. */

export interface Share {
  mode: ShareMode;
  token: string | null;
}

const keyInAccount = (id: string) => {
  const { account } = accountState();
  return account ? keyOf(scopeOf(account), id) : keyOf(DEVICE, id);
};

const watchSession = <T>(answer: Reply<T>): Reply<T> => {
  if (!answer.ok && answer.status === 401) sessionEnded();
  return answer;
};

const shareOf = ({ shareMode, shareToken }: Pick<DrawingMeta, 'shareMode' | 'shareToken'>): Share => ({ mode: shareMode, token: shareToken });

/** What this device remembers about the link, for the first moment and without a connection. */
export async function knownShare(id: string): Promise<Share | null> {
  const board = await getBoard(keyInAccount(id)).catch(() => undefined);
  return board ? shareOf(board) : null;
}

async function remember(id: string, item: DrawingMeta) {
  const { shareMode, shareToken } = item;
  // Not being able to remember it here changes nothing about the link.
  await patchBoard(keyInAccount(id), (board) => (board ? { ...board, shareMode, shareToken } : null)).catch(() => undefined);
  tell({ type: 'list' });
}

export async function readShare(id: string): Promise<Reply<Share>> {
  const answer = watchSession(await api<{ item: DrawingMeta }>('GET', `/api/drawings/${id}`));
  if (!answer.ok) return answer;
  await remember(id, answer.data.item);
  return { ok: true, data: shareOf(answer.data.item) };
}

export async function changeShare(id: string, change: ShareRequest): Promise<Reply<Share>> {
  const answer = watchSession(await api<{ item: DrawingMeta }>('POST', `/api/drawings/${id}/share`, { body: change }));
  if (!answer.ok) return answer;
  await remember(id, answer.data.item);
  return { ok: true, data: shareOf(answer.data.item) };
}

/** `token`: of the link the board was opened with. */
export const listVersions = async (id: string, token?: string): Promise<Reply<{ items: VersionMeta[] }>> =>
  watchSession(await api('GET', `/api/drawings/${id}/versions`, { token }));

export const nameVersion = async (id: string, name: string, token?: string): Promise<Reply<{ item: VersionMeta }>> =>
  watchSession(await api('POST', `/api/drawings/${id}/versions`, { body: { name }, token }));

export const readVersion = async (id: string, version: string, token?: string): Promise<Reply<VersionContent>> =>
  watchSession(await api('GET', `/api/drawings/${id}/versions/${version}`, { token }));

/** Only the owner can, and only named versions; the automatic ones make room by themselves. */
export const removeVersion = async (id: string, version: string): Promise<Reply<{ ok: true }>> =>
  watchSession(await api('DELETE', `/api/drawings/${id}/versions/${version}`));
