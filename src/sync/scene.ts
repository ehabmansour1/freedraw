import type { Scene } from '@/engine/types';
import { DEVICE } from './account';
import { tell } from './channel';
import { ifFree } from './locks';
import { PictureLoader, picturesIn } from './pictures';
import { BoardProblem, findPlace } from './places';
import { Remote } from './remote';
import { isLoaded, type StoredBoard } from './slice';
import { storeThumb, thumbState } from './thumbs';
import { uploadBoard } from './upload';

const isNewerElsewhere = ({ listed, since }: StoredBoard) => listed !== null && listed.rev > since;

/** The whole board as one piece, or null when it is neither here nor reachable. */
export const loadScene = async (id: string, shareToken?: string): Promise<Scene | null> => (await readScene(id, shareToken))?.scene ?? null;

/** Like loadScene. `whole` is false when the account has something newer, or a picture, that could not be fetched. */
export async function readScene(id: string, shareToken?: string): Promise<{ scene: Scene; whole: boolean } | null> {
  let place;
  try {
    place = await findPlace({ boardId: id, shareToken });
  } catch (error) {
    if (error instanceof BoardProblem) return null;
    throw error;
  }
  const { vault } = place;
  if (isNewerElsewhere(place.board)) {
    // Changed on another device since it was last opened here. Without a connection the older state has to do.
    await new Remote(vault, { id }).finish(true);
  }
  const { elements, board } = (await vault.update('all', (s) => ({ elements: [...s.els.values()].filter((el) => !el.deleted), board: s.board })))!;
  const { title, settings } = board;
  const wanted = picturesIn(elements);
  const files = Object.fromEntries((await vault.files(wanted)).map((file) => [file.id, file]));
  const missing = wanted.filter((file) => !files[file]);
  if (missing.length && board.scope !== DEVICE) {
    await new PictureLoader({ id, token: shareToken }, (found) => Object.assign(files, found)).load(vault, missing);
  }
  const whole = !isNewerElsewhere(board) && wanted.every((file) => files[file]);
  return { scene: { format: 'freedraw', v: 1, title, settings, elements, files }, whole };
}

/** Makes up for pictures that a closing page left behind. */
export async function drawLateThumbs(boards: readonly StoredBoard[]): Promise<void> {
  try {
    for (const board of boards) {
      if (!isLoaded(board) || isNewerElsewhere(board)) continue;
      const state = await thumbState(board);
      // A tab that has the board open takes care of it.
      if (state === 'ok' || !(await ifFree(board.key, async () => true))) continue;
      if (state === 'late') {
        const scene = await loadScene(board.id);
        if (!scene) continue;
        await storeThumb(board.key, scene);
        tell({ type: 'picture', key: board.key });
      }
      if (board.scope !== DEVICE) await uploadBoard(board.key);
    }
  } catch {
    // The list shows a drawn placeholder instead.
  }
}
