import { exportFile, fileName } from '@/export/save';
import { exportHtml } from '@/export/html';
import { exportPdf } from '@/export/pdf';
import { exportPng } from '@/export/png';
import { exportSvg } from '@/export/svg';
import { mirrorBox, titleIn } from '@/export/view';
import { els, getEl, newId, type EditorState } from '@/editor/store';
import { makeEl } from '@/editor/actions/make';
import { rehomed } from '@/editor/actions/units';
import { center, elBox } from '@/engine/geometry';
import type { Box, El, Lang, Pt, Scene } from '@/engine/types';
import { readPicture, withPictures } from '../draw/pictures';
import { saveFile } from '../files';
import { changeBoard, openDesk } from './desk';
import { around, cornerFor, FRAME, type Size } from './flow';
import { growFrame, mustLieIn, saysGrown } from './frame';
import { knownItems, sceneOn } from './look';
import { bytesOf } from './make-board';
import { mainBox } from './outline';
import { Problem } from './problem';
import type { Download, PicturePlace } from './ticket';
import { countPicture, countUpload, type Work } from './work';
import { newWords } from './words';

/** Boards that leave as files, and pictures that come in. */

export async function makeFile(work: Work, boardId: string, how: Download): Promise<{ file: Blob; name: string }> {
  await countPicture(work);
  const desk = await openDesk(work, boardId);
  // A link may be with somebody else since then.
  if (desk.board.trashedAt !== null) throw new Problem('This board is in the trash, so it cannot be downloaded.');
  if (how.items) knownItems(sceneOn(desk), how.items);
  const scene = await withPictures(boardId, sceneOn(desk));
  const lang = how.language ?? scene.settings.baseLang;
  const o = {
    lang,
    theme: how.theme ?? 'light',
    ...(how.transparent && { paper: null }),
    ...(how.area && { box: lang === scene.settings.baseLang ? how.area : mirrorBox(how.area) }),
    ...(how.items && { ids: how.items }),
    ...(how.scale && { scale: how.scale }),
  };
  const make = {
    png: () => exportPng(scene, o),
    pdf: () => exportPdf(scene, { ...o, pages: how.one_page_per_frame ? 'frames' : 'board' }),
    svg: () => exportSvg(scene, o),
    html: () => exportHtml(scene, o),
    freedraw: () => exportFile(scene, { ids: how.items }),
  };
  const file = await make[how.format]();
  return { file, name: fileName(titleIn(scene, lang), file.type) };
}

/** Longest side a picture gets on the board unless it is told, like in the browser. */
const SIDE = 480;

export async function addPicture(work: Work, boardId: string, bytes: Uint8Array, how: PicturePlace): Promise<{ el: El; notes: string[] }> {
  const picture = await readPicture(bytes);
  if (!picture) throw new Problem('This is no picture that can be read. Use PNG, JPEG or WebP, up to 40 megapixels.');
  await countUpload(work);
  return changeBoard(work, boardId, async (editor) => {
    const s = editor.getState();
    const grown = new Set<string>();
    if (how.in && getEl(s, how.in)?.type !== 'frame') throw new Problem(`"${how.in}" is not a frame.`);
    const { w: pw, h: ph } = picture.file;
    const home = how.in ? elBox(getEl(s, how.in)!) : null;
    const present = how.in ? around(els(s).filter((el) => el.frame === how.in && el.type !== 'line').map((el) => elBox(el))) : null;
    const room = { w: home ? home.w - FRAME.pad * 2 : SIDE, h: home && !present ? home.h - FRAME.head - FRAME.pad : SIDE };
    const [most, high] = [room.w, room.h].map((side) => Math.min(SIDE, Math.max(40, side)));
    const w = how.w ?? pw * Math.min(1, most / pw, high / ph);
    const size = { w, h: (w * ph) / pw };
    const free = home ? placeIn(home, present, size, s.viewLang) : placeBeside(s, size);
    const at = { x: how.x ?? free.x, y: how.y ?? free.y };
    if (home) {
      if (how.x !== undefined || how.y !== undefined) mustLieIn('picture', center({ ...at, ...size }), how.in!, home);
      else growFrame(editor, how.in!, { ...at, ...size }, grown);
    }
    const el = makeEl(editor, 'image', { ...at, ...size }, {
      id: newId(), fileId: picture.id, alt: newWords(how.alt, s.viewLang), frame: how.in ?? null, z: s.topZ()[0],
    });
    // The picture goes first: a board that shows one nobody has would stay grey.
    await saveFile(boardId, picture.id, picture.bytes);
    // Without being told, it belongs to the slide it was put on, like everything else.
    const now = editor.getState();
    now.put(how.in ? [el] : rehomed(now, [el]));
    return { el, notes: saysGrown(editor, grown) };
  });
}

function placeBeside(s: EditorState, { w }: Size): Pt {
  const { x, y } = cornerFor(mainBox(s), s.viewLang);
  return { x: s.viewLang === 'ar' ? x - w : x, y };
}

/** In the middle of an empty frame, under its name, otherwise below what is in there. */
function placeIn(frame: Box, present: Box | null, { w, h }: Size, lang: Lang): Pt {
  if (present) return { x: lang === 'ar' ? frame.x + frame.w - FRAME.pad - w : frame.x + FRAME.pad, y: present.y + present.h + FRAME.pad };
  const spare = frame.h - FRAME.head - FRAME.pad - h;
  return { x: frame.x + Math.max(FRAME.pad, (frame.w - w) / 2), y: frame.y + FRAME.head + Math.max(0, spare / 2) };
}

/** The pictures of a drawing that is about to be put on a board. */
export async function savePictures(work: Work, boardId: string, files: Scene['files']): Promise<void> {
  for (const file of Object.values(files)) {
    await countUpload(work);
    await saveFile(boardId, file.id, bytesOf(file));
  }
}
