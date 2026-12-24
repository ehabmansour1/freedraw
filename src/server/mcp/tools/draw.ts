import { z } from 'zod';
import type { Editor } from '@/editor/store';
import { els, toScene } from '@/editor/store';
import type { El, Scene } from '@/engine/types';
import { subset } from '@/export/view';
import { findTemplate, TEMPLATES } from '@/templates';
import { inLang } from '@/templates/in-lang';
import { withPictures } from '../../draw/pictures';
import { MAX_ELEMENTS, MAX_IMAGE } from '../../limits';
import { answer, changed, placed, touched } from '../answer';
import { changeBoard, openDesk } from '../desk';
import { ABOUT_DIAGRAMS, diagramScene } from '../diagram';
import { drawItems } from '../draw';
import { addPicture, savePictures } from '../files';
import { putScene, renamed, withArrows } from '../insert';
import { ABOUT_ITEMS, newItem } from '../items';
import { knownItems } from '../look';
import { MAX_CONTENT, openFile } from '../make-board';
import { boxOf } from '../outline';
import { Problem } from '../problem';
import { giveTicket, picturePlace } from '../ticket';
import { addTool, boardLink, type Toolbox } from '../toolbox';
import { board, itemIds, place } from '../words';

const spot = {
  x: place.x.optional().describe('Left edge. Left out, it goes beside what is there'),
  y: place.y.optional().describe('Top edge'),
};

/** What came in as a whole was laid out before. Only on a board in use can it lie on something. */
const whole = (editor: Editor, id: string, before: number, made: El[], notes: string[] = []) =>
  answer(editor, id, touched(editor, made.map((el) => el.id)), { check: before > 0, notes });

export function drawing(box: Toolbox) {
  addTool(box, 'freedraw_draw', {
    title: 'Draw on board',
    description: [
      'Adds shapes, notes, texts, arrows, frames, tables, timelines, pen strokes and legends to a board. Returns their ids and places.',
      ABOUT_ITEMS,
      'Give x and y, or "near" another item, or neither: then items are lined up in reading order beside what is there. Boxes grow with their text. Arrows connect items by "from" and "to" (an id, or a "ref" of this call). They leave and arrive wherever it is nearest and take the direct way, also over what stands in between: the answer names such crossings, and "points" lead an arrow around.',
      'Example: [{"type":"shape","ref":"a","title":"Request"},{"type":"shape","ref":"b","title":"Approval","near":{"item":"a"}},{"type":"arrow","from":"a","to":"b","label":"sends"}]',
    ].join('\n'),
    does: 'adds',
    input: z.strictObject({ board, items: z.array(newItem).min(1).max(300) }),
    output: changed,
    run: ({ board: id, items }, work) =>
      changeBoard(work, id, (editor) => {
        const { items: drawn, notes, grown } = drawItems(editor, items);
        return answer(editor, id, drawn, { check: true, also: grown, notes });
      }),
  });

  addTool(box, 'freedraw_draw_diagram', {
    title: 'Draw diagram from text',
    description: ['Draws a flowchart, a process with lanes or a mind map from a few lines of text, and places every step by itself. Easier than freedraw_draw for anything made of steps and arrows.', ABOUT_DIAGRAMS].join('\n'),
    does: 'adds',
    input: z.strictObject({
      board,
      text: z.string().min(1).max(20_000),
      ...spot,
    }),
    output: changed,
    run: ({ board: id, text, ...at }, work) =>
      changeBoard(work, id, async (editor) => {
        const s = editor.getState();
        const { scene, notes } = await diagramScene(text, s.viewLang);
        return whole(editor, id, els(s).length, putScene(editor, scene, at), notes);
      }),
  });

  addTool(box, 'freedraw_insert', {
    title: 'Insert ready-made drawing',
    description:
      'Adds a ready-made drawing to a board that is there already: a template (see freedraw_create_board), everything or some items of another board with their pictures and arrows, or the text of a .freedraw or Excalidraw file. Give one of the three.',
    does: 'adds',
    input: z.strictObject({
      board,
      template: z.enum(TEMPLATES.map((t) => t.id)).optional(),
      from_board: board.optional().describe('Copy from this board'),
      items: itemIds.optional().describe('With from_board: only these, with the arrows between them; a frame brings everything in it'),
      content: z.string().max(MAX_CONTENT).optional().describe('The JSON text of the file'),
      ...spot,
    }),
    output: changed,
    run: ({ board: id, template, from_board, items, content, ...at }, work) =>
      changeBoard(work, id, async (editor) => {
        if ([template, from_board, content].filter((given) => given !== undefined).length !== 1) throw new Problem('Give one of "template", "from_board" and "content".');
        if (items && !from_board) throw new Problem('"items" needs "from_board".');
        const s = editor.getState();
        const before = els(s).length;
        let scene: Scene;
        if (template) {
          const found = findTemplate(template)!;
          scene = inLang(await found.build(), s.viewLang);
          // An empty board becomes the template, as it does by hand.
          if (!before) {
            s.setSettings({ paper: scene.settings.paper });
            if (!s.title.trim()) s.setTitle(found.name[s.viewLang]);
          }
        } else if (from_board) {
          const other = toScene((await openDesk(work, from_board)).editor.getState());
          if (items) knownItems(other, items);
          scene = await withPictures(from_board, subset(other, items && withArrows(other, items)));
        } else scene = await openFile(content!);
        const more = scene.elements.filter((el) => !el.deleted).length;
        if (before + more > MAX_ELEMENTS) throw new Problem(`A board holds 5,000 items. This one has ${before}, and ${more} more do not fit.`);
        await savePictures(work, id, scene.files);
        const made = putScene(editor, scene, at);
        return whole(editor, id, before, made, renamed(editor, scene));
      }),
  });

  addTool(box, 'freedraw_add_picture', {
    title: 'Add picture',
    description:
      'Puts a PNG, JPEG or WebP picture on a board; convert others, such as GIF, SVG or HEIC, first. A small one can be given as "data". Without it the answer is a link that takes the file itself, up to 4 MB: curl -T photo.jpg "<link>". Addresses of pictures on the web are not opened.',
    does: 'adds',
    input: z.strictObject({ board, data: z.string().max(MAX_IMAGE * 2).optional().describe('The bytes in base64'), ...picturePlace.shape }),
    output: z.object({ item: placed.optional(), notes: z.array(z.string()).optional(), link: z.string(), upload_link: z.string().optional(), expires: z.string().optional() }),
    async run({ board: id, data, ...how }, work) {
      if (data === undefined) {
        const ticket = giveTicket(work.permit.id, { do: 'picture', board: id, how });
        return { data: { link: boardLink(id), upload_link: ticket.link, expires: ticket.expires } };
      }
      const { el, notes } = await addPicture(work, id, Buffer.from(data.replace(/^data:[^,]*,/, ''), 'base64'), how);
      return { data: { item: { id: el.id, type: 'image', box: boxOf(el) }, ...(notes.length && { notes }), link: boardLink(id) } };
    },
  });
}
