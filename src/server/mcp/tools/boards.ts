import { z } from 'zod';
import { STATUS } from '@/engine/theme';
import type { Lang, Scene } from '@/engine/types';
import { copyTitle } from '@/sync/copy-title';
import type { DrawingMeta } from '@/sync/types';
import { TEMPLATES, findTemplate } from '@/templates';
import { inLang } from '@/templates/in-lang';
import { createEditor, DEFAULT_SETTINGS } from '@/editor/store';
import { withPictures } from '../../draw/pictures';
import { openStudio } from '../../draw/studio';
import { listBoards, patchBoard } from '../../drawings';
import { MAX_TITLE } from '../../limits';
import { answer, placed, touched } from '../answer';
import { changeBoard, openDesk } from '../desk';
import { diagramScene } from '../diagram';
import { sceneOn } from '../look';
import { makeBoard, MAX_CONTENT, openFile } from '../make-board';
import { Problem } from '../problem';
import { giveTicket } from '../ticket';
import { addTool, boardLink, type Toolbox } from '../toolbox';
import { versionScene } from '../versions';
import { board, boardTitle, lang, langOfText, status, versionId, words, writeWords } from '../words';

const paper = z.enum(['dots', 'grid', 'lines', 'script', 'plain']);

const listed = z.object({
  id: z.string(), title: z.string(), link: z.string(), items: z.number(), updated: z.string(),
  starred: z.boolean().optional(), sharing: z.enum(['view', 'edit']).optional(), trashed: z.string().optional(),
});

const row = (b: DrawingMeta): z.infer<typeof listed> => ({
  id: b.id, title: b.title, link: boardLink(b.id), items: b.count, updated: new Date(b.updatedAt).toISOString(),
  ...(b.starred && { starred: true }), ...(b.shareMode !== 'off' && { sharing: b.shareMode }),
  ...(b.trashedAt !== null && { trashed: new Date(b.trashedAt).toISOString() }),
});

const made = z.object({ board: z.string(), title: z.string(), link: z.string() });

const TITLE = boardTitle.describe('Up to 200 characters');

export function boardReading(box: Toolbox) {
  addTool(box, 'freedraw_list_boards', {
    title: 'List boards',
    description:
      'Lists the boards in the account of the person, last changed first, or searches their titles and texts. Boards that were drawn without signing in stay on the device and are not here.',
    does: 'reads',
    quotes: true,
    input: z.strictObject({
      query: z.string().max(200).optional().describe('Words that all have to appear, in Arabic or English'),
      filter: z.enum(['all', 'starred', 'trash']).default('all'),
      limit: z.int().min(1).max(100).default(30),
      offset: z.int().min(0).default(0),
    }),
    output: z.object({ boards: z.array(listed), total: z.number(), has_more: z.boolean(), next_offset: z.number().optional() }),
    async run({ query, filter, limit, offset }, work) {
      const all = await listBoards(work.userId, filter, query ?? '');
      const more = offset + limit < all.length;
      return {
        data: { boards: all.slice(offset, offset + limit).map(row), total: all.length, has_more: more, ...(more && { next_offset: offset + limit }) },
      };
    },
  });
}

export function boardWriting(box: Toolbox) {
  addTool(box, 'freedraw_create_board', {
    title: 'Create board',
    description: [
      'Creates a board: an empty one, one of the ready-made templates, or a diagram drawn from a few lines of text. Returns its id and link, and the items of a diagram.',
      `Templates: ${TEMPLATES.map((t) => `${t.id} (${t.description.en.replace(/\.$/, '')})`).join('; ')}.`,
    ].join('\n'),
    does: 'adds',
    input: z.strictObject({
      title: TITLE.optional(),
      language: lang.optional().describe('Main language, which decides the direction: ar runs from right to left, en from left to right. Cannot be changed later. Left out, it follows the title or the diagram'),
      template: z.enum(TEMPLATES.map((t) => t.id)).optional(),
      diagram: z.string().max(20_000).optional().describe('Text of a diagram, written as freedraw_draw_diagram explains'),
      paper: paper.optional(),
    }),
    output: made.extend({ items: z.array(placed).optional(), total: z.number().optional(), notes: z.array(z.string()).optional() }),
    async run({ title, language, template, diagram, paper: sheet }, work) {
      if (template && diagram) throw new Problem('Give either "template" or "diagram", then add the other one with freedraw_insert or freedraw_draw_diagram.');
      const own: Lang = language ?? langOfText(title ?? diagram ?? '', 'ar');
      let scene: Scene = { format: 'freedraw', v: 1, title: '', settings: { ...DEFAULT_SETTINGS, baseLang: own }, elements: [], files: {} };
      let notes: string[] = [];
      if (template) {
        await openStudio();
        const found = findTemplate(template)!;
        scene = { ...inLang(await found.build(), own), title: found.name[own] };
      } else if (diagram) ({ scene, notes } = await diagramScene(diagram, own));
      scene = { ...scene, title: title ?? scene.title, settings: { ...scene.settings, ...(sheet && { paper: sheet }) } };
      const id = await makeBoard(work, scene);
      const head = { board: id, title: scene.title, link: boardLink(id) };
      if (!diagram) return { data: head };
      const editor = createEditor(scene);
      const { items, total, notes: said } = answer(editor, id, touched(editor, scene.elements.map((el) => el.id)), { notes }).data;
      return { data: { ...head, items, ...(total && { total }), ...(said && { notes: said }) } };
    },
  });

  addTool(box, 'freedraw_open_file', {
    title: 'Open file as board',
    description:
      'Makes a new board from a .freedraw or Excalidraw file. Files up to 1 MB can be given as "content". Without it the answer is a link that takes the file itself, up to 4 MB: curl -T board.freedraw "<link>". Larger ones are opened by the person on the website.',
    does: 'adds',
    input: z.strictObject({ title: TITLE.optional(), content: z.string().max(MAX_CONTENT).optional().describe('The JSON text of the file') }),
    output: z.object({
      board: z.string().optional(), title: z.string().optional(), link: z.string().optional(),
      upload_link: z.string().optional(), expires: z.string().optional(),
    }),
    async run({ title, content }, work) {
      if (content === undefined) {
        const { link, expires } = giveTicket(work.permit.id, { do: 'open', title });
        return { data: { upload_link: link, expires } };
      }
      const scene = await openFile(content);
      const id = await makeBoard(work, { ...scene, title: title ?? scene.title });
      return { data: { board: id, title: title ?? scene.title, link: boardLink(id) } };
    },
  });

  addTool(box, 'freedraw_update_board', {
    title: 'Change board settings',
    description: 'Renames a board, stars it, or changes its paper and what its statuses are called. Only what is given changes.',
    does: 'sets',
    quotes: true,
    input: z.strictObject({
      board,
      title: TITLE.optional(),
      starred: z.boolean().optional(),
      paper: paper.optional().describe('script has the four lines of a calligraphy exercise book'),
      status_names: z.partialRecord(status, words).optional().describe('New names, such as {"done": {"ar": "مكتمل", "en": "Complete"}}. A side that is not given stays as it was; "" brings back the usual name'),
    }),
    output: z.object({ board: listed }),
    async run({ board: id, title, starred, paper: sheet, status_names }, work) {
      if (title || sheet || status_names) {
        await changeBoard(work, id, (editor) => {
          const { settings, viewLang, setSettings, setTitle } = editor.getState();
          if (title) setTitle(title);
          const names = { ...settings.statusNames };
          for (const [key, given] of Object.entries(status_names ?? {}) as [keyof typeof names, z.infer<typeof words>][]) {
            const name = writeWords(names[key] ?? STATUS[key].name, given, viewLang);
            if (Math.max(name.ar.length, name.en.length) > 200) throw new Problem('The name of a status can have 200 characters.');
            if (name.ar || name.en) names[key] = name;
            else delete names[key];
          }
          if (sheet || status_names) setSettings({ ...(sheet && { paper: sheet }), statusNames: names });
        });
      }
      return { data: { board: row(await patchBoard(id, work.who, starred === undefined ? {} : { starred })) } };
    },
  });

  addTool(box, 'freedraw_duplicate_board', {
    title: 'Duplicate board',
    description: 'Makes a copy of a board with everything on it, as it is now or as it was in an older version. The copy is not shared.',
    does: 'adds',
    input: z.strictObject({ board, title: TITLE.optional(), version: versionId.optional().describe('Id from freedraw_list_versions') }),
    output: made,
    async run({ board: id, title, version }, work) {
      const desk = await openDesk(work, id);
      const scene = await withPictures(id, version ? await versionScene(desk.board, version) : sceneOn(desk));
      const name = (title ?? copyTitle(scene.title)).slice(0, MAX_TITLE);
      const copy = await makeBoard(work, { ...scene, title: name });
      return { data: { board: copy, title: name, link: boardLink(copy) } };
    },
  });

  addTool(box, 'freedraw_trash_board', {
    title: 'Move board to trash',
    description: 'Moves a board to the trash, where it can be restored for 30 days. Its share link stops working. Deleting for good is left to the person, on the website.',
    does: 'sets',
    input: z.strictObject({ board }),
    output: z.object({ board: listed }),
    run: async ({ board: id }, work) => ({ data: { board: row(await patchBoard(id, work.who, { trashed: true })) } }),
  });

  addTool(box, 'freedraw_restore_board', {
    title: 'Restore board from trash',
    description: 'Takes a board out of the trash. If it was shared, its link works again.',
    does: 'adds',
    input: z.strictObject({ board }),
    output: z.object({ board: listed }),
    run: async ({ board: id }, work) => ({ data: { board: row(await patchBoard(id, work.who, { trashed: false })) } }),
  });
}
