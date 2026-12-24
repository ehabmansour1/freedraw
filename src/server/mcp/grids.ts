import { z } from 'zod';
import { fitted } from '@/editor/actions/sizing';
import {
  withColumn, withMilestone, withMilestoneMoved, withoutColumn, withoutMilestone, withoutRow, withRow,
} from '@/editor/tools/text-fields';
import type { Editor } from '@/editor/store';
import { resizeAbout } from '@/editor/actions/sizing';
import type { Lang, TableEl, TimelineEl } from '@/engine/types';
import { mayChange, need } from './edit';
import { Problem } from './problem';
import { itemId, status, words, writeWords, type Words } from './words';

/** Rows, columns and cells of a table, and the milestones of a timeline. */

const index = z.int().min(0).max(499);

export const tableStep = z.strictObject({
  do: z.enum(['set_cell', 'add_row', 'add_column', 'delete_row', 'delete_column', 'set_width', 'set_header']),
  row: index.optional().describe('Counted from 0, the header row included'),
  column: index.optional().describe('Counted from 0, from the side where reading starts'),
  text: words.optional().describe('For set_cell'),
  cells: z.array(words).max(100).optional().describe('Texts of the new row or column'),
  width: z.number().min(32).max(5_000).optional().describe('For set_width, in board units'),
  header: z.boolean().optional().describe('For set_header'),
});
type TableStep = z.infer<typeof tableStep>;

const MAX_ROWS = 500;
const MAX_COLUMNS = 100;

function put(el: TableEl, row: number, column: number, text: Words, lang: Lang): TableEl {
  return { ...el, cells: el.cells.map((cells, r) => (r === row ? cells.map((cell, c) => (c === column ? writeWords(cell, text, lang) : cell)) : cells)) };
}

function stepOnTable(el: TableEl, step: TableStep, lang: Lang): TableEl {
  const { row, column } = step;
  const known = (at: number | undefined, count: number, name: string): number => {
    if (at === undefined) throw new Problem(`"${step.do}" needs "${name}".`);
    if (at >= count) throw new Problem(`There is no ${name} ${at}: this table has ${count}, counted from 0.`);
    return at;
  };
  const texts = step.cells ?? [];
  const fits = (count: number, what: string) => {
    if (texts.length > count) throw new Problem(`${texts.length} cells were given, but this table has ${count} ${what}.`);
  };
  switch (step.do) {
    case 'set_cell':
      if (step.text === undefined) throw new Problem('"set_cell" needs "text".');
      return put(el, known(row, el.rows.length, 'row'), known(column, el.cols.length, 'column'), step.text, lang);
    case 'add_row': {
      if (el.rows.length >= MAX_ROWS) throw new Problem(`A table has at most ${MAX_ROWS} rows.`);
      fits(el.cols.length, 'columns');
      const at = Math.min(row ?? el.rows.length, el.rows.length);
      return texts.reduce<TableEl>((t, text, c) => put(t, at, c, text, lang), withRow(el, at));
    }
    case 'add_column': {
      if (el.cols.length >= MAX_COLUMNS) throw new Problem(`A table has at most ${MAX_COLUMNS} columns.`);
      fits(el.rows.length, 'rows');
      const at = Math.min(column ?? el.cols.length, el.cols.length);
      return texts.reduce<TableEl>((t, text, r) => put(t, r, at, text, lang), withColumn(el, at, lang));
    }
    case 'delete_row':
      if (el.rows.length < 2) throw new Problem('A table keeps its last row. Delete the whole table with freedraw_delete_items.');
      return withoutRow(el, known(row, el.rows.length, 'row'));
    case 'delete_column':
      if (el.cols.length < 2) throw new Problem('A table keeps its last column. Delete the whole table with freedraw_delete_items.');
      return withoutColumn(el, known(column, el.cols.length, 'column'), lang);
    case 'set_width': {
      const at = known(column, el.cols.length, 'column');
      if (step.width === undefined) throw new Problem('"set_width" needs "width".');
      const cols = el.cols.map((w, i) => (i === at ? step.width! : w));
      return { ...el, cols, ...resizeAbout(el, cols.reduce((a, b) => a + b, 0), el.h, lang === 'ar' ? 1 : 0, 0, el.angle) };
    }
    case 'set_header':
      return { ...el, header: step.header ?? true };
  }
}

export function changeTable(editor: Editor, id: string, steps: TableStep[]) {
  const s = editor.getState();
  const el = need(editor, id);
  if (el.type !== 'table') throw new Problem(`"${id}" is not a table.`);
  mayChange(el);
  s.put([fitted(steps.reduce((t, step) => stepOnTable(t, step, s.viewLang), el), s.viewLang)]);
}

export const timelineStep = z.strictObject({
  do: z.enum(['add', 'set', 'delete', 'move_earlier', 'move_later']),
  milestone: itemId.optional().describe('Id of the milestone, from freedraw_read_board. For add: the one it comes after; the end when left out'),
  first: z.boolean().optional().describe('For add: before all others'),
  title: words.optional(),
  body: words.optional().describe('Small line below, usually the date'),
  status: status.optional(),
});
type TimelineStep = z.infer<typeof timelineStep>;

const MAX_MILESTONES = 200;

function stepOnTimeline(el: TimelineEl, step: TimelineStep, lang: Lang): TimelineEl {
  const fill = (line: TimelineEl, id: string): TimelineEl => ({
    ...line,
    items: line.items.map((m) => (m.id !== id ? m : {
      ...m,
      ...(step.title !== undefined && { title: writeWords(m.title, step.title, lang) }),
      ...(step.body !== undefined && { body: writeWords(m.body, step.body, lang) }),
      ...(step.status && { status: step.status }),
    })),
  });
  if (step.milestone !== undefined && !el.items.some((m) => m.id === step.milestone)) throw new Problem(`There is no milestone "${step.milestone}" on this timeline.`);
  if (step.do === 'add') {
    if (el.items.length >= MAX_MILESTONES) throw new Problem(`A timeline has at most ${MAX_MILESTONES} milestones.`);
    const added = withMilestone(el, step.first ? null : (step.milestone ?? el.items.at(-1)?.id ?? null));
    return fill(added.el, added.id);
  }
  if (step.milestone === undefined) throw new Problem(`"${step.do}" needs "milestone".`);
  switch (step.do) {
    case 'set':
      return fill(el, step.milestone);
    case 'delete':
      if (el.items.length < 2) throw new Problem('A timeline keeps its last milestone. Delete the whole timeline with freedraw_delete_items.');
      return withoutMilestone(el, step.milestone);
    case 'move_earlier':
      return withMilestoneMoved(el, step.milestone, -1);
    case 'move_later':
      return withMilestoneMoved(el, step.milestone, 1);
  }
}

export function changeTimeline(editor: Editor, id: string, steps: TimelineStep[]) {
  const s = editor.getState();
  const el = need(editor, id);
  if (el.type !== 'timeline') throw new Problem(`"${id}" is not a timeline.`);
  mayChange(el);
  s.put([fitted(steps.reduce((t, step) => stepOnTimeline(t, step, s.viewLang), el), s.viewLang)]);
}
