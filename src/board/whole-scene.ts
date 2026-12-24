import { toScene, type Editor } from '@/editor/store';
import { withAllPictures } from '@/sync/pictures';

/** The board as it is now, together with the pictures this page is still waiting for. `missing`: how many cannot be had. */
export const wholeScene = (editor: Editor, { boardId, shareToken }: { boardId: string; shareToken?: string }) =>
  withAllPictures(toScene(editor.getState()), { id: boardId, token: shareToken });
