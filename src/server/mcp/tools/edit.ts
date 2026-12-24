import { z } from 'zod';
import { els, getEl } from '@/editor/store';
import { answer, changed, touched } from '../answer';
import { ACTIONS, arrange } from '../arrange';
import { changeBoard } from '../desk';
import { changeItems, removeItems } from '../edit';
import { changeTable, changeTimeline, tableStep, timelineStep } from '../grids';
import { ABOUT_ITEMS, itemChange } from '../items';
import { describeItem } from '../outline';
import { addTool, boardLink, type Toolbox } from '../toolbox';
import { board, itemId, itemIds, words } from '../words';

const KEPT = 'If a person changed the board since your last call, the board as it was goes into its history first.';

export function editing(box: Toolbox) {
  addTool(box, 'freedraw_edit_items', {
    title: 'Edit items',
    description: [
      `Changes items on a board: texts, translations, colours, status, place, size, arrows, frames. Only the fields that are given change. Places are where things stand in the end, so the order of the changes does not matter. ${KEPT}`,
      ABOUT_ITEMS,
      'To translate, give only the other side: {"id": "…", "title": {"en": "Approval"}}.',
    ].join('\n'),
    does: 'sets',
    quotes: true,
    input: z.strictObject({ board, changes: z.array(itemChange).min(1).max(500) }),
    output: changed,
    run: ({ board: id, changes }, work) =>
      changeBoard(work, id, (editor) => {
        const check = changes.some((c) => [c.x, c.y, c.w, c.h, c.from, c.to, c.points].some((given) => given !== undefined));
        const { ids, notes } = changeItems(editor, changes);
        return answer(editor, id, touched(editor, ids), { check, notes });
      }),
  });

  addTool(box, 'freedraw_arrange_items', {
    title: 'Arrange items',
    description:
      'Moves, aligns, spreads, tidies, groups, locks, stacks or copies items. A group always goes as a whole, and a frame takes what is in it along; locking a frame does not lock what is in it. start is where reading begins: the right side on an Arabic board. tidy puts a loose heap in neat rows; in_order lines the items up in the order you give, for example frames that are slides. frame draws a frame around the items. Copies go beside the originals and say in "copy_of" what they were made from.',
    does: 'changes',
    quotes: true,
    input: z.strictObject({
      board,
      action: z.enum(ACTIONS),
      items: itemIds,
      by: z.strictObject({ dx: z.number().min(-1e6).max(1e6), dy: z.number().min(-1e6).max(1e6) }).optional().describe('For move, and for duplicate to say how far away the copy goes'),
      title: words.optional().describe('Of the new frame'),
    }),
    output: changed,
    run: ({ board: id, action, items, by, title }, work) =>
      changeBoard(work, id, (editor) => {
        const { ids, copyOf } = arrange(editor, action, items, by, title);
        const quiet = /lock|group|front|back|forward/.test(action);
        return answer(editor, id, touched(editor, ids).map((one) => ({ ...one, copy_of: copyOf?.get(one.el.id) })), { check: !quiet });
      }),
  });

  addTool(box, 'freedraw_delete_items', {
    title: 'Delete items',
    description: `Deletes items from a board, and the arrows between them. What is in a frame stays, unless you ask for with_contents. ${KEPT}`,
    does: 'sets',
    input: z.strictObject({ board, items: itemIds, with_contents: z.boolean().default(false).describe('Also delete everything that is in the frames') }),
    output: z.object({
      deleted: z.number(), left: z.number(), link: z.string(),
      loose_arrows: z.array(z.string()).optional().describe('Arrows that are left with one end free. Connect them to something else, or delete them'),
    }),
    run: ({ board: id, items, with_contents }, work) =>
      changeBoard(work, id, (editor) => {
        const { deleted, loose } = removeItems(editor, items, with_contents);
        return { data: { deleted, left: els(editor.getState()).length, ...(loose.length && { loose_arrows: loose.slice(0, 100) }), link: boardLink(id) } };
      }),
  });

  const whole = z.object({ item: z.looseObject({ id: z.string(), type: z.string(), box: z.array(z.number()) }), link: z.string() });

  addTool(box, 'freedraw_edit_table', {
    title: 'Edit table',
    description: 'Writes cells of a table, and adds or deletes rows and columns. Steps run in order, and each one counts rows and columns as the step before left them. A plain text goes to the side of its letters; to replace what is shown, name the side: {"en": "…"}. Returns the table.',
    does: 'changes',
    quotes: true,
    input: z.strictObject({ board, table: itemId, steps: z.array(tableStep).min(1).max(500) }),
    output: whole,
    run: ({ board: id, table, steps }, work) =>
      changeBoard(work, id, (editor) => {
        changeTable(editor, table, steps);
        const s = editor.getState();
        return { data: { item: describeItem(getEl(s, table)!, s), link: boardLink(id) } };
      }),
  });

  addTool(box, 'freedraw_edit_timeline', {
    title: 'Edit timeline',
    description: 'Adds, changes, moves and deletes the milestones of a timeline. Steps run in order. Returns the whole timeline.',
    does: 'changes',
    quotes: true,
    input: z.strictObject({ board, timeline: itemId, steps: z.array(timelineStep).min(1).max(200) }),
    output: whole,
    run: ({ board: id, timeline, steps }, work) =>
      changeBoard(work, id, (editor) => {
        changeTimeline(editor, timeline, steps);
        const s = editor.getState();
        return { data: { item: describeItem(getEl(s, timeline)!, s), link: boardLink(id) } };
      }),
  });
}
