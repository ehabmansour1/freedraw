import { promisify } from 'node:util';
import { gunzip } from 'node:zlib';
import type { Scene } from '@/engine/types';
import type { VersionContent } from '@/sync/types';
import type { Board } from '../access';
import { HttpError } from '../errors';
import { readVersion } from '../versions';
import { Problem } from './problem';

const unzip = promisify(gunzip);

export async function versionContent(boardId: string, versionId: string): Promise<VersionContent> {
  const packed = await readVersion(boardId, versionId).catch((error: unknown) => {
    if (error instanceof HttpError && error.code === 'not_found') throw new Problem(`This board has no version "${versionId}". Call freedraw_list_versions for the ids; old ones make room for new ones.`);
    throw error;
  });
  const data = await unzip(packed);
  return JSON.parse(data.toString('utf8')) as VersionContent;
}

export async function versionScene(board: Board, versionId: string): Promise<Scene> {
  const { title, settings, elements } = await versionContent(board.id, versionId);
  return { format: 'freedraw', v: 1, title, settings, elements, files: {} };
}
