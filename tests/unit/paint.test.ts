import { beforeEach, describe, expect, it } from 'vitest';
import { makeEl, setStatus } from '@/editor/actions';
import { createEditor, selected, type Editor } from '@/editor/store';
import { paintFill, paintPattern, paintStroke } from '@/editor/ui/shell/paint';
import { STATUS } from '@/engine/theme';
import type { El, ShapeEl } from '@/engine/types';

const box = { x: 0, y: 0, w: 100, h: 60 };
let editor: Editor;
const place = (...list: El[]) => {
  editor.getState().put(list);
  editor.getState().select(list.map((el) => el.id));
};
const first = () => selected(editor.getState())[0] as ShapeEl;

beforeEach(() => {
  editor = createEditor();
});

describe('colours from the style panel', () => {
  it('take the place of a status and show at once', () => {
    place(makeEl(editor, 'shape', box, { fillStyle: 'none' }));
    setStatus(editor, 'done');
    paintFill(editor, '#d0bfff');
    expect(first()).toMatchObject({ status: null, fill: '#d0bfff', fillStyle: 'hachure' });
  });

  it('are one undo step', () => {
    place(makeEl(editor, 'shape', box, { status: 'blocked' }));
    const before = first();
    paintStroke(editor, '#1971c2');
    expect(first()).toMatchObject({ status: null, stroke: '#1971c2', fill: STATUS.blocked.fill });
    editor.getState().undo();
    expect(first()).toMatchObject({ status: 'blocked', stroke: before.stroke });
  });

  it('leave the pattern of each element alone', () => {
    place(makeEl(editor, 'shape', box, { fillStyle: 'dots', status: null }), makeEl(editor, 'note', box, { fillStyle: 'solid', status: null }));
    paintFill(editor, '#ffc9c9');
    expect(selected(editor.getState()).map((el) => [el.type, el.fillStyle]).sort()).toEqual([['note', 'solid'], ['shape', 'dots']]);
  });

  it('keep the status of a box under another pattern, but not without one', () => {
    place(makeEl(editor, 'shape', box, { status: 'done' }));
    paintPattern(editor, 'cross');
    expect(first()).toMatchObject({ status: 'done', fillStyle: 'cross' });
    paintPattern(editor, 'none');
    expect(first()).toMatchObject({ status: null, fillStyle: 'none', fill: STATUS.done.fill });
  });

  it('never touch locked elements', () => {
    place(makeEl(editor, 'shape', box, { locked: true, fill: '#ffffff' }));
    paintFill(editor, '#ffc9c9');
    expect(first().fill).toBe('#ffffff');
  });

  it('go to the brush when nothing is selected', () => {
    editor.getState().setBrush({ fillStyle: 'none' });
    paintFill(editor, '#ffc9c9');
    expect(editor.getState().brush).toMatchObject({ fill: '#ffc9c9', fillStyle: 'hachure' });
  });
});
