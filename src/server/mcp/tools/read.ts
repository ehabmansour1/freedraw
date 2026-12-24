import { z } from 'zod';
import { resolver } from '@/editor/actions/units';
import { els, getEl } from '@/editor/store';
import { boxHit, elBox } from '@/engine/geometry';
import { normalizeSearch } from '@/engine/text';
import type { El } from '@/engine/types';
import { elementText } from '../../element-text';
import { openDesk } from '../desk';
import { appear, boxOfItems } from '../live';
import { boxAround, knownItems, lookAt, sceneOn } from '../look';
import { boxOf, contentBox, describeItem, inReadingOrder, mainBox, MAX_ITEM, namesOn, typeName } from '../outline';
import { Problem } from '../problem';
import { addTool, boardLink, type Toolbox } from '../toolbox';
import { versionScene } from '../versions';
import { countPicture } from '../work';
import { area, board, itemId, itemIds, lang, theme, versionId } from '../words';

const TYPES = ['shape', 'note', 'text', 'arrow', 'frame', 'table', 'timeline', 'pen', 'image', 'legend'] as const;

export function reading(box: Toolbox) {
  addTool(box, 'freedraw_read_board', {
    title: 'Read board',
    description: [
      'Lists what is on a board: every item with its id, place, texts in Arabic and English, status, and what arrows connect. The order is that of reading, row by row from the top; a frame is followed by what is in it, and arrows come after the items they connect.',
      '"box" is [x, y, width, height] in board units; y grows downwards. Coordinates are those of the main language of the board; the other language shows the same board mirrored.',
      'Use the filters for a part of a large board. A long table comes in parts: read the rest with "items" and "first_row". See the drawing itself with freedraw_see_board.',
    ].join('\n'),
    does: 'reads',
    quotes: true,
    input: z.strictObject({
      board,
      items: itemIds.optional().describe('Only these'),
      frame: itemId.optional().describe('Only what is in this frame'),
      area: area.optional().describe('Only what touches this part of the board'),
      types: z.array(z.enum(TYPES)).optional(),
      search: z.string().max(200).optional().describe('Only items whose texts have all these words'),
      detail: z.boolean().default(false).describe('Also colours, fonts, sizes and points'),
      first_row: z.int().min(0).max(499).optional().describe('Where to begin in a long table, counted from 0'),
      limit: z.int().min(1).max(500).default(200),
      offset: z.int().min(0).default(0),
    }),
    output: z.object({
      board: z.object({
        id: z.string(), title: z.string(), link: z.string(), language: lang, paper: z.string(), sharing: z.enum(['off', 'view', 'edit']),
        updated: z.string(), box: z.array(z.number()).nullable(), trashed: z.boolean().optional(),
        status_names: z.record(z.string(), z.unknown()).describe('What the statuses are called on this board'),
        arrow_names: z.record(z.string(), z.unknown()).describe('What the kinds of arrows mean'),
      }),
      items: z.array(z.looseObject({ id: z.string(), type: z.string(), box: z.array(z.number()) })),
      total: z.number(),
      has_more: z.boolean(),
      next_offset: z.number().optional(),
    }),
    async run({ board: id, items, frame, area: part, types, search, detail, first_row, limit, offset }, work) {
      const desk = await openDesk(work, id);
      const { board: b, editor } = desk;
      const s = editor.getState();
      if (items) knownItems(sceneOn(desk), items);
      if (frame && getEl(s, frame)?.type !== 'frame') throw new Problem(`There is no frame "${frame}" on this board.`);
      const resolve = resolver(s);
      const wanted = items && new Set(items);
      const kinds = types && new Set<string>(types);
      const terms = normalizeSearch(search ?? '').split(' ').filter(Boolean);
      const within = (el: El): boolean => {
        for (let e: El | undefined = el, hops = 0; e?.frame && hops < 50; e = s.base[e.frame], hops++) if (e.frame === frame) return true;
        return false;
      };
      const matches = (el: El) =>
        (!wanted || wanted.has(el.id)) && (!frame || within(el)) && (!kinds || kinds.has(typeName(el))) &&
        (!part || boxHit(part, elBox(el, resolve))) && (!terms.length || terms.every((term) => normalizeSearch(elementText(el)).includes(term)));
      const found = inReadingOrder(s).filter(matches);
      const page: ReturnType<typeof describeItem>[] = [];
      let room = MAX_ITEM;
      for (const el of found.slice(offset, offset + limit)) {
        const item = describeItem(el, s, { detail, firstRow: first_row });
        room -= JSON.stringify(item).length;
        if (room < 0 && page.length) break;
        page.push(item);
      }
      appear(work, id, items ? { ids: items, box: boxOfItems(s, items) } : { box: part });
      const next = offset + page.length;
      const all = contentBox(s);
      const { statuses, arrows } = namesOn(s);
      return {
        data: {
          board: {
            id: b.id, title: b.title, link: boardLink(b.id), language: b.settings.baseLang, paper: b.settings.paper, sharing: b.shareMode,
            updated: new Date(b.updatedAt).toISOString(), box: all && boxOf(all),
            status_names: { ...b.settings.statusNames, ...(els(s).length && statuses) }, arrow_names: els(s).length ? arrows : {}, ...(b.trashedAt !== null && { trashed: true }),
          },
          items: page,
          total: found.length,
          has_more: next < found.length,
          ...(next < found.length && { next_offset: next }),
        },
      };
    },
  });

  addTool(box, 'freedraw_see_board', {
    title: 'See board',
    description:
      'Returns a picture of a board, or of a part of it, as people see it. Good for checking a drawing: overlaps, text that is too long, arrows that cross. Small writing on a large board gets readable with "items" or "area".',
    does: 'reads',
    quotes: true,
    input: z.strictObject({
      board,
      items: itemIds.optional().describe('Zoom in on these items; a frame shows everything in it'),
      area: area.optional().describe('Zoom in on this part, in the units of freedraw_read_board'),
      language: lang.optional().describe('Show this language. The main one of the board when left out'),
      theme: theme.optional(),
      version: versionId.optional().describe('Show an older version, by its id from freedraw_list_versions'),
    }),
    output: z.object({ board: z.string(), title: z.string(), area: z.array(z.number()), width: z.number(), height: z.number(), hint: z.string().optional() }),
    async run({ board: id, items, area: part, language, theme: look, version }, work) {
      if (items && part) throw new Problem('Give either "items" or "area".');
      await countPicture(work);
      const desk = await openDesk(work, id);
      const scene = version ? await versionScene(desk.board, version) : sceneOn(desk);
      if (!scene.elements.some((el) => !el.deleted)) throw new Problem('This board is empty, so there is nothing to see.');
      const seen = await lookAt(id, scene, { lang: language, theme: look, area: items ? boxAround(scene, items) : part });
      if (!version) appear(work, id, { ids: items, box: items || part ? seen.area : null });
      // Something lost far away makes everything else tiny.
      const [all, main] = items || part || version ? [null, null] : [contentBox(desk.editor.getState()), mainBox(desk.editor.getState())];
      const lost = all && main && Math.max(all.w, all.h) > 2 * Math.max(main.w, main.h);
      return {
        data: {
          board: id, title: scene.title, area: boxOf(seen.area), width: seen.width, height: seen.height,
          ...(lost && { hint: `Some items lie far away from the rest. The main part is the area ${boxOf(main).join(', ')}.` }),
        },
        blocks: [{ type: 'image', ...seen.picture }],
      };
    },
  });
}
