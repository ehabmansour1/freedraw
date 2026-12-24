import { newId } from '@/editor/store';
import { fromBase64 } from '@/export/binary';
import { openBoardData } from '@/export/open-board';
import { ImportError, type ImportProblem } from '@/export/problem';
import type { FileData, Scene } from '@/engine/types';
import { deleteBoard } from '../cleanup';
import { readPicture } from '../draw/pictures';
import { openStudio } from '../draw/studio';
import { createBoard } from '../drawings';
import { saveFile } from '../files';
import { MAX_ELEMENTS, MAX_TITLE } from '../limits';
import { freshDesk, saveDesk } from './desk';
import { PartSaved, Problem } from './problem';
import { countNewBoard, type Work } from './work';

/** Longer texts do not fit into one call of a tool. A link takes 4 MB. */
export const MAX_CONTENT = 1_000_000;

export const bytesOf = (file: Pick<FileData, 'dataUrl'>) => fromBase64(file.dataUrl.slice(file.dataUrl.indexOf(',') + 1));

/** A new board on the account, with everything that is in `scene`. Returns its id. Half a board is not kept. */
export async function makeBoard(work: Work, scene: Scene): Promise<string> {
  await openStudio();
  const elements = scene.elements.filter((el) => !el.deleted);
  if (elements.length > MAX_ELEMENTS) throw new Problem(`A board holds 5,000 items, and this has ${elements.length}.`);
  await countNewBoard(work);
  const id = newId();
  await createBoard(work.userId, { id, title: scene.title.trim().slice(0, MAX_TITLE), settings: scene.settings });
  try {
    for (const file of Object.values(scene.files)) await saveFile(id, file.id, bytesOf(file));
    await saveDesk(work, await freshDesk(work, id, { ...scene, elements }));
  } catch (error) {
    await deleteBoard(id);
    throw error instanceof PartSaved ? error.cause : error;
  }
  return id;
}

const WRONG: Record<ImportProblem, string> = {
  unsupported: 'This is neither a .freedraw file nor an Excalidraw file. Both are JSON.',
  newer: 'This file was made with a newer version of freedraw.',
  empty: 'There is nothing in this file.',
  too_large: 'This file is too large.',
};

async function read(dataUrl: string): Promise<FileData> {
  const picture = await readPicture(bytesOf({ dataUrl }));
  if (!picture) throw new Error('no picture');
  return picture.file;
}

/** What is in the text of a .freedraw or Excalidraw file. */
export async function openFile(text: string): Promise<Scene> {
  await openStudio();
  try {
    return await openBoardData(JSON.parse(text), read);
  } catch (error) {
    if (error instanceof SyntaxError) throw new Problem(WRONG.unsupported);
    if (error instanceof ImportError) throw new Problem(WRONG[error.problem]);
    throw error;
  }
}
