import { toScene } from '@/editor/store';
import { drawThumb } from '@/export/thumb';
import { withPictures } from '../draw/pictures';
import { saveThumb } from '../files';
import { describeError } from '../log';
import { openDesk } from './desk';
import type { Work } from './work';

/** Small enough to be read again after every change. */
const PICTURES = 8 * 1024 * 1024;
/** An app often makes one change after the other. Only the last one is worth a picture. */
const PAUSE = 3_000;

/**
 * The picture in the list of boards. A browser draws it whenever somebody
 * leaves a board, but nobody may ever open one that an app has just made.
 * `rev`: what the board looked like when this was asked for.
 */
export async function redrawThumb(work: Work, boardId: string, rev: number | undefined): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, PAUSE));
  try {
    const { board, editor } = await openDesk(work, boardId);
    if (rev !== undefined && board.rev !== rev) return;
    const blob = await drawThumb(await withPictures(boardId, toScene(editor.getState()), PICTURES));
    if (blob) await saveThumb(boardId, new Uint8Array(await blob.arrayBuffer()));
  } catch (error) {
    // The next change tries again, and so does the next browser.
    console.warn(`[mcp] thumbnail ${describeError(error)}`);
  }
}
