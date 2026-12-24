import { beforeEach, describe, expect, it } from 'vitest';
import { commandById, runCommand, runnable } from '@/editor/commands';
import { cellIn, divided, milestoneIn, touch, touchAt, useTouched } from '@/editor/commands/touched';
import type { EditorEnv } from '@/editor/env';
import { createEditor, getEl, type Editor } from '@/editor/store';
import {
  withColumn, withMilestone, withMilestoneMoved, withMilestoneStatus, withoutColumn, withoutMilestone, withoutRow, withRow,
} from '@/editor/tools/text-fields';
import { listenTyping } from '@/editor/tools/text-session';
import { table, timeline } from '@/editor/ui/panels/shared/make';
import { partEntries } from '@/editor/ui/shell/part-entries';
import { layoutTimeline } from '@/engine/render/layout';
import { bi } from '@/engine/theme';
import type { Lang, TableEl, TimelineEl } from '@/engine/types';
import { elementSchema } from '@/server/validate';

const ENV: EditorEnv = { boardId: 'b', role: 'owner', lang: 'ar', user: null };
const LANGS: Lang[] = ['ar', 'en'];

/** Three rows and two columns; every cell says where it was at first. */
const grid = (o: Partial<TableEl> = {}): TableEl => ({
  ...table({ x: 100, y: 50, w: 300, h: 150 }, {
    cells: [0, 1, 2].map((r) => [0, 1].map((c) => bi(`${r}${c}`))), cols: [180, 120], rows: [40, 70, 40],
  }), ...o,
});
const plan = (n = 3): TimelineEl => timeline({ x: 0, y: 0, w: n * 200, h: 240 }, {
  title: bi('الخطة', 'Plan'), items: Array.from({ length: n }, (_, i) => ({ id: `m${i}`, title: bi(`محطة ${i}`), body: bi(), status: 'plain' as const })),
});

const sum = (v: number[]) => v.reduce((a, b) => a + b, 0);
const words = (el: TableEl) => el.cells.map((row) => row.map((c) => c.ar));
const names = (el: TimelineEl) => el.items.map((m) => m.title.ar);

function expectWhole(el: TableEl) {
  expect(el.cells).toHaveLength(el.rows.length);
  for (const row of el.cells) expect(row).toHaveLength(el.cols.length);
  expect(el.w).toBeCloseTo(sum(el.cols));
  expect(el.h).toBeCloseTo(sum(el.rows));
}

describe('rows and columns', () => {
  it('come and go anywhere and keep the table whole', () => {
    const el = grid();
    const cases = [withRow(el), withRow(el, 0), withRow(el, 2), withoutRow(el, 1), withColumn(el, 0, 'ar'), withColumn(el, 2, 'en'), withoutColumn(el, 0, 'ar')];
    cases.forEach(expectWhole);
    expect(words(withRow(el, 1))).toEqual([['00', '01'], ['', ''], ['10', '11'], ['20', '21']]);
    expect(words(withColumn(el, 1, 'ar'))[0]).toEqual(['00', '', '01']);
    expect(words(withoutRow(el, 1))).toEqual([['00', '01'], ['20', '21']]);
    expect(words(withoutColumn(el, 0, 'ar'))).toEqual([['01'], ['11'], ['21']]);
  });

  it('leave the reading side of the table where it is', () => {
    const el = grid();
    const right = el.x + el.w;
    for (const next of [withColumn(el, 1, 'ar'), withoutColumn(el, 1, 'ar')]) expect(next.x + next.w).toBeCloseTo(right);
    for (const next of [withColumn(el, 1, 'en'), withoutColumn(el, 1, 'en')]) expect(next.x).toBeCloseTo(el.x);
    for (const next of [withRow(el, 0), withoutRow(el, 0)]) expect(next.y).toBeCloseTo(el.y);
  });

  it('never disappear completely', () => {
    const one = { ...grid(), cells: [[bi('أ')]], cols: [300], rows: [150] };
    expect(withoutRow(one, 0)).toBe(one);
    expect(withoutColumn(one, 0, 'ar')).toBe(one);
  });

  it('do not copy the height of a long text', () => {
    expect(withRow(grid({ rows: [40, 40, 300] })).rows.at(-1)).toBe(40);
  });
});

describe('milestones', () => {
  it('are added behind another one, at the start or at the end', () => {
    const el = plan();
    const { el: next, id } = withMilestone(el, 'm0');
    expect(next.items.map((m) => m.id)).toEqual(['m0', id, 'm1', 'm2']);
    expect(withMilestone(el, null).el.items[0].title).toEqual(bi());
    expect(withMilestone(el, 'gone').el.items[3].title).toEqual(bi());
  });

  it('get a wider timeline before they get too narrow, around the same middle', () => {
    let el = plan();
    const middle = el.x + el.w / 2;
    for (let i = 0; i < 7; i++) el = withMilestone(el, null).el;
    expect(el.w / el.items.length).toBeGreaterThanOrEqual(120);
    expect(el.x + el.w / 2).toBeCloseTo(middle);
  });

  it('move, change their status and go, but the last one stays', () => {
    const el = plan();
    expect(names(withMilestoneMoved(el, 'm0', 1))).toEqual(['محطة 1', 'محطة 0', 'محطة 2']);
    expect(withMilestoneMoved(el, 'm0', -1)).toBe(el);
    expect(withMilestoneMoved(el, 'm2', 1)).toBe(el);
    expect(withMilestoneStatus(el, 'm1', 'done').items.map((m) => m.status)).toEqual(['plain', 'done', 'plain']);
    expect(names(withoutMilestone(el, 'm1'))).toEqual(['محطة 0', 'محطة 2']);
    const one = plan(1);
    expect(withoutMilestone(one, 'm0')).toBe(one);
  });
});

describe.each(LANGS)('commands for parts, board shown in %s', (lang) => {
  let editor: Editor;
  const put = (el: TableEl | TimelineEl) => {
    editor.getState().put([el]);
    editor.getState().select([el.id]);
  };
  const run = (id: string) => expect(runCommand(id, editor, ENV), id).toBe(true);
  const now = <T extends TableEl | TimelineEl>() => divided(editor.getState()) as T;
  /** Middle of a cell on the screen: column 0 is on the right in Arabic. */
  const middleOf = (el: TableEl, row: number, col: number) => {
    const before = sum(el.cols.slice(0, col)) + el.cols[col] / 2;
    return { x: lang === 'ar' ? el.x + el.w - before : el.x + before, y: el.y + sum(el.rows.slice(0, row)) + el.rows[row] / 2 };
  };

  beforeEach(() => {
    useTouched.setState({ at: null });
    editor = createEditor();
    editor.getState().setViewLang(lang);
    listenTyping(editor);
  });

  it('work on the cell that was pressed last, and on the last one before that', () => {
    put(grid());
    expect(cellIn(now<TableEl>())).toEqual({ row: 2, col: 1 });
    touchAt(editor.getState(), middleOf(now<TableEl>(), 1, 0));
    expect(cellIn(now<TableEl>())).toEqual({ row: 1, col: 0 });
    run('column-after');
    expect(words(now<TableEl>())[1]).toEqual(['10', '', '11']);
    // The empty column lies between the two old ones, seen from the reading side.
    const el = now<TableEl>();
    expect(Math.sign(middleOf(el, 0, 2).x - middleOf(el, 0, 0).x)).toBe(lang === 'ar' ? -1 : 1);
  });

  it('go on with the new row, so pressing twice makes two', () => {
    put(grid());
    touchAt(editor.getState(), middleOf(now<TableEl>(), 0, 1));
    run('row-below');
    run('row-below');
    expect(words(now<TableEl>()).map((r) => r[0])).toEqual(['00', '', '', '10', '20']);
    expect(cellIn(now<TableEl>())).toEqual({ row: 2, col: 1 });
  });

  it('are one undo step each and give the server a valid element', () => {
    for (const id of ['row-above', 'row-below', 'row-delete', 'column-before', 'column-after', 'column-delete', 'table-header']) {
      put(grid());
      const before = now<TableEl>();
      run(id);
      const after = now<TableEl>();
      expectWhole(after);
      expect(elementSchema.safeParse(after).success, id).toBe(true);
      editor.getState().undo();
      const back = now<TableEl>();
      expect([words(back), back.header, Math.round(back.x), Math.round(back.w), Math.round(back.h)], id)
        .toEqual([words(before), before.header, Math.round(before.x), Math.round(before.w), Math.round(before.h)]);
      editor.getState().remove([before.id]);
    }
  });

  it('are not offered for the last row, the last column, locked tables or two of them', () => {
    put(grid({ cells: [[bi('أ')]], cols: [300], rows: [150] }));
    expect(runnable(commandById('row-delete'), editor, ENV)).toBe(false);
    expect(runnable(commandById('column-delete'), editor, ENV)).toBe(false);
    const one = now<TableEl>();
    const two = grid();
    editor.getState().put([two]);
    editor.getState().select([one.id, two.id]);
    expect(runnable(commandById('row-below'), editor, ENV)).toBe(false);
    editor.getState().select([two.id]);
    editor.getState().patch([two.id], { locked: true });
    expect(runnable(commandById('row-below'), editor, ENV)).toBe(false);
    expect(partEntries(editor.getState())).toEqual([]);
  });

  it('go on typing in the new row, as two undo steps', () => {
    put(grid());
    const { id } = now<TableEl>();
    const s = editor.getState();
    s.set({ editing: { id, field: 'cell', item: '0,0' } });
    touch(id, '0,0');
    s.begin();
    s.patch([id], (el) => (el.type === 'table' ? { cells: el.cells.map((row, r) => (r ? row : [bi('جديد'), row[1]])) } : null));
    run('row-below');
    expect(editor.getState().editing).toEqual({ id, field: 'cell', item: '1,0' });
    editor.getState().set({ editing: null });
    editor.getState().undo();
    expect(words(now<TableEl>())).toEqual([['جديد', '01'], ['10', '11'], ['20', '21']]);
    editor.getState().undo();
    expect(words(now<TableEl>())[0][0]).toBe('00');
  });

  it('find the milestone nearest to a press', () => {
    put(plan());
    const el = now<TimelineEl>();
    const { xs, lineY } = layoutTimeline(el, lang);
    // Time runs from the reading side.
    expect(xs[0] > xs[2]).toBe(lang === 'ar');
    touchAt(editor.getState(), { x: xs[1] + 4, y: lineY });
    expect(milestoneIn(el)).toBe(1);
    expect(partEntries(editor.getState())[0]).toMatchObject({ ar: 'المحطة «محطة 1»' });
  });

  it('add a milestone, ask for its name, and take both back at once', () => {
    put(plan());
    touch(now<TimelineEl>().id, 'm0');
    run('milestone-after');
    const el = now<TimelineEl>();
    const added = el.items[1];
    expect(editor.getState().editing).toEqual({ id: el.id, field: 'title', item: added.id });
    editor.getState().patch([el.id], (e) => (e.type === 'timeline' ? { items: e.items.map((m) => (m.id === added.id ? { ...m, title: bi('تسليم') } : m)) } : null));
    editor.getState().set({ editing: null });
    expect(names(now<TimelineEl>())).toEqual(['محطة 0', 'تسليم', 'محطة 1', 'محطة 2']);
    editor.getState().undo();
    expect(names(now<TimelineEl>())).toEqual(['محطة 0', 'محطة 1', 'محطة 2']);
  });

  it('move, colour and delete milestones', () => {
    put(plan());
    touch(now<TimelineEl>().id, 'm0');
    expect(runnable(commandById('milestone-earlier'), editor, ENV)).toBe(false);
    run('milestone-later');
    run('milestone-done');
    expect(now<TimelineEl>().items.map((m) => [m.id, m.status])).toEqual([['m1', 'plain'], ['m0', 'done'], ['m2', 'plain']]);
    expect(commandById('milestone-done').checked?.(editor, ENV)).toBe(true);
    run('milestone-delete');
    expect(names(now<TimelineEl>())).toEqual(['محطة 1', 'محطة 2']);
    run('milestone-delete');
    expect(runnable(commandById('milestone-delete'), editor, ENV)).toBe(false);
    expect(elementSchema.safeParse(now()).success).toBe(true);
    for (let i = 0; i < 4; i++) editor.getState().undo();
    expect(now<TimelineEl>().items.map((m) => [m.id, m.status])).toEqual([['m0', 'plain'], ['m1', 'plain'], ['m2', 'plain']]);
  });

  it('open the text of the part that was pressed, and the first one before that', () => {
    put(grid());
    const { id } = now();
    run('edit-text');
    expect(editor.getState().editing).toEqual({ id, field: 'cell', item: '0,0' });
    editor.getState().set({ editing: null });
    touchAt(editor.getState(), middleOf(now<TableEl>(), 2, 1));
    run('edit-text');
    expect(editor.getState().editing).toEqual({ id, field: 'cell', item: '2,1' });
    editor.getState().set({ editing: null });
    put(plan());
    touch(now().id, 'm2');
    run('edit-text');
    expect(editor.getState().editing).toEqual({ id: now().id, field: 'title', item: 'm2' });
  });

  it('forget a cell that is gone', () => {
    put(grid());
    touch(now().id, '2,1');
    run('row-delete');
    expect(cellIn(now<TableEl>())).toEqual({ row: 1, col: 1 });
    expect(getEl(editor.getState(), now().id)).toBeDefined();
  });
});
