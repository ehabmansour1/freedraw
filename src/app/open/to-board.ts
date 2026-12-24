import type { Bi, Lang, Pt } from '@/engine/types';
import type { ImportProblem } from '@/export';
import type { Shared } from '@/pwa/shared';

/** Turns files and shared content into boards. Everything heavy is loaded when there is something to open. */

const withoutEnding = (name: string) => name.replace(/\.[^.]+$/, '');
export const isPicture = (file: File) => file.type.startsWith('image/');

export type Problem = ImportProblem | 'storage';

/** An ImportError says itself what is wrong with a file. Anything else happened while saving the board. */
export const problemOf = (error: unknown): Problem =>
  error instanceof Error && 'problem' in error ? (error.problem as ImportProblem) : 'storage';

/** Some files come with a reason of their own, such as a PDF with a password. */
export const detailOf = (error: unknown): Bi | undefined =>
  error instanceof Error && 'detail' in error ? (error.detail as Bi | undefined) : undefined;

/** One board per file. A picture made by freedraw brings its board along. */
export async function boardFromFile(file: File): Promise<string> {
  const [{ importAny }, { createBoard }] = await Promise.all([import('@/export'), import('@/sync/boards')]);
  const scene = await importAny(file);
  return createBoard({ title: scene.title || withoutEnding(file.name), lang: scene.settings.baseLang, scene });
}

/** Picture size on the new board, and the space between what was shared. */
const VIEW = { w: 1000, h: 800 };
const GAP = 48;

/** Pictures side by side and the words under them, on one board. null when there was nothing to show. */
export async function boardFromShare(shared: Shared, lang: Lang): Promise<string | null> {
  // Apps repeat themselves: the address is often part of the text already.
  const words = [shared.text, shared.url].filter((s, i, all) => s && !all.slice(0, i).some((before) => before.includes(s))).join('\n');
  const board = shared.files.find((file) => !isPicture(file)) ?? (shared.files.length === 1 && !words ? shared.files[0] : null);
  if (board) return boardFromFile(board);

  const [{ addImage, contentBox, pasteText }, { createEditor, DEFAULT_SETTINGS, toScene }, { createBoard }, { loadFonts }] =
    await Promise.all([import('@/editor/actions'), import('@/editor/store'), import('@/sync/boards'), import('@/engine/text')]);
  // Texts are measured, so the fonts have to be there first.
  await loadFonts();
  const editor = createEditor(undefined, { settings: { ...DEFAULT_SETTINGS, baseLang: lang }, viewLang: lang, viewport: VIEW });

  let at: Pt = { x: 0, y: 0 };
  for (const picture of shared.files) {
    await addImage(editor, picture, at);
    const box = contentBox(editor);
    // The next one goes on in reading direction.
    if (box) at = { x: lang === 'ar' ? box.x - GAP - VIEW.w * 0.3 : box.x + box.w + GAP + VIEW.w * 0.3, y: 0 };
  }

  if (words) {
    const box = contentBox(editor);
    await pasteText(editor, words, box ? { x: box.x + box.w / 2, y: box.y + box.h + GAP * 2 } : at);
  }
  // Also withdraws the question how to paste a list: this editor is never shown.
  editor.getState().select([]);

  const scene = toScene(editor.getState());
  if (!scene.elements.length) return null;
  return createBoard({ title: shared.title || undefined, lang, scene });
}
