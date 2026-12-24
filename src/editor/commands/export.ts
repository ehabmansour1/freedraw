import { toast } from '@/components';
import type { Bi } from '@/engine/types';
import type { ExportOptions } from '@/export/options';
import { ImportError } from '@/export/problem';
import { copyPng, download, exportFile } from '@/export/save';
import { insertScene } from '../actions';
import type { EditorEnv } from '../env';
import { toScene, type Editor } from '../store';
import { printBoard } from '../ui/shell/print';
import { say } from './board';
import { pickFile } from './files';
import { opensPanel } from './insert';
import type { Command } from './types';

/** Getting a board out of the app, and other boards into it. */

/** What is on screen now: the shown language and the current theme. */
const asShown = (editor: Editor): ExportOptions => {
  const { viewLang, theme, selection } = editor.getState();
  return { lang: viewLang, theme, ids: selection.length ? selection : undefined };
};

/** The writers are loaded when they are first needed; drawing does not wait for them. */
const writers = () => import('@/export');

type Make = (scene: ReturnType<typeof toScene>, o: ExportOptions) => Promise<Blob> | Blob;

async function saveAs(editor: Editor, env: EditorEnv, make: Make) {
  try {
    const scene = toScene(editor.getState());
    // A file is made of the whole board. Parts of it are a choice in the export dialog.
    download(await make(scene, { ...asShown(editor), ids: undefined }), scene.title);
  } catch {
    toast(say(env, 'تعذّر إنشاء الملف. حاول مرة أخرى.', 'The file could not be made. Try again.'), { tone: 'error' });
  }
}

const saver = (id: string, title: Bi, keywords: string, make: Make): Command => ({
  id, group: 'export', viewer: true, title, keywords, run: (editor, env) => saveAs(editor, env, make),
});

async function copyPicture(editor: Editor, env: EditorEnv) {
  const some = editor.getState().selection.length > 0;
  try {
    await copyPng(toScene(editor.getState()), asShown(editor));
    toast(some ? say(env, 'نُسخ المحدد كصورة', 'Selection copied as a picture') : say(env, 'نُسخت اللوحة كصورة', 'Board copied as a picture'), { tone: 'ok' });
  } catch {
    toast(say(env, 'لم يسمح المتصفح بالنسخ. نزّل الصورة بدلًا من ذلك.', 'The browser did not allow copying. Download the picture instead.'), {
      tone: 'error',
      action: { label: say(env, 'تنزيل', 'Download'), run: () => void saveAs(editor, env, async (scene, o) => (await writers()).exportPng(scene, o)) },
    });
  }
}

/** Everything that is exported here can be opened again, web pages and PDF files included. */
const BOARD_FILES = '.freedraw,.excalidraw,.json,.png,.svg,.html,.htm,.pdf';

async function openFile(editor: Editor, env: EditorEnv) {
  const file = await pickFile(BOARD_FILES);
  if (!file) return;
  try {
    const { importAny } = await writers();
    insertScene(editor, await importAny(file));
  } catch (error) {
    const reason: Bi = (error instanceof ImportError && error.detail) || { ar: 'لا يحتوي هذا الملف على رسم يمكن فتحه.', en: 'There is no drawing in this file that can be opened.' };
    toast(reason[env.lang], { tone: 'error' });
  }
}

export const EXPORT_COMMANDS: Command[] = [
  {
    id: 'export', group: 'export', viewer: true, title: { ar: 'تصدير…', en: 'Export…' }, keywords: 'تنزيل حفظ ملف صورة download save',
    shortcuts: [{ code: 'KeyE', mod: true, shift: true }], run: opensPanel('export'),
  },
  {
    id: 'copy-image', group: 'export', viewer: true, title: { ar: 'نسخ كصورة', en: 'Copy as picture' }, keywords: 'حافظة clipboard png',
    shortcuts: [{ code: 'KeyC', mod: true, shift: true }], run: copyPicture,
  },
  saver('export-png', { ar: 'تنزيل صورة PNG', en: 'Download PNG picture' }, 'صورة image', async (scene, o) => (await writers()).exportPng(scene, o)),
  saver('export-svg', { ar: 'تنزيل رسم SVG', en: 'Download SVG drawing' }, 'متجه vector', async (scene, o) => (await writers()).exportSvg(scene, o)),
  saver('export-pdf', { ar: 'تنزيل ملف PDF', en: 'Download PDF file' }, 'طباعة print', async (scene, o) => (await writers()).exportPdf(scene, o)),
  saver('export-html', { ar: 'تنزيل صفحة تفاعلية (HTML)', en: 'Download interactive page (HTML)' }, 'ويب صفحة web page', async (scene, o) => (await writers()).exportHtml(scene, o)),
  saver('export-file', { ar: 'تنزيل ملف freedraw', en: 'Download freedraw file' }, 'نسخة احتياطية ملف اللوحة board backup', (scene) => exportFile(scene)),
  {
    id: 'open-file', group: 'export', title: { ar: 'إضافة رسم من ملف…', en: 'Add a drawing from a file…' }, keywords: 'فتح استيراد open import excalidraw freedraw',
    run: openFile,
  },
  {
    id: 'print', group: 'export', viewer: true, title: { ar: 'طباعة…', en: 'Print…' }, keywords: 'ورق paper',
    shortcuts: [{ code: 'KeyP', mod: true }], run: (editor) => printBoard(editor),
  },
];
