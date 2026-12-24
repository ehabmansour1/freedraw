import { describe, expect, it } from 'vitest';
import { makeEl, setStyle } from '@/editor/actions';
import { createEditor } from '@/editor/store';
import { linkFrom } from '@/editor/ui/shell/Dialogs';
import { styleValues } from '@/editor/ui/shell/style-values';
import { INK, LINE_KIND, STATUS } from '@/engine/theme';

const box = { x: 0, y: 0, w: 100, h: 60 };
const editor = createEditor();
const brush = editor.getState().brush;
const make = (type: Parameters<typeof makeEl>[1], extra: object = {}) => makeEl(editor, type, box, extra);
const read = (list: ReturnType<typeof make>[], tool: 'select' | 'shape' | 'eraser' = 'select') => styleValues({ tool, brush }, list);

it('styles the elements that were meant, also when the selection has changed meanwhile', () => {
  const board = createEditor();
  const [a, b] = [make('text'), make('text')];
  board.getState().put([a, b]);
  board.getState().select([b.id]);
  setStyle(board, { font: 'naskh' }, [a.id]);
  const { base, brush: now } = board.getState();
  expect([base[a.id], base[b.id], now]).toMatchObject([{ font: 'naskh' }, { font: brush.font }, { font: brush.font }]);
});

describe('what the style panel shows', () => {
  it('is nothing without a selection or a drawing tool', () => {
    expect(read([])).toBeNull();
    expect(read([], 'eraser')).toBeNull();
  });

  it('is the brush while a drawing tool is active', () => {
    const v = read([], 'shape')!;
    expect(v.brush).toBe(true);
    expect(v.get('fillStyle')).toBe(brush.fillStyle);
    expect(v.has('status')).toBe(false);
  });

  it('is the common value, or nothing where the elements differ', () => {
    const v = read([make('shape', { stroke: '#e03131', opacity: 50 }), make('shape', { stroke: '#1971c2', opacity: 50 })])!;
    expect(v.get('opacity')).toBe(50);
    expect(v.get('stroke')).toBeUndefined();
  });

  it('is only what applies to the types in it', () => {
    expect(read([make('text')])!.has('fill')).toBe(false);
    expect(read([make('image')])!.has('stroke')).toBe(false);
    const mixed = read([make('shape'), make('line')])!;
    expect(mixed.has('fill')).toBe(true);
    expect(mixed.has('routing')).toBe(false);
  });

  it('is the colour that is really on the board', () => {
    expect(read([make('line', { kind: 'return', stroke: INK })])!.get('stroke')).toBe(LINE_KIND.return.stroke);
    const done = read([make('shape', { status: 'done', fillStyle: 'none' })])!;
    expect(done.get('fill')).toBe(STATUS.done.fill);
    expect(done.get('fillStyle')).toBe('hachure');
  });

  it('leaves locked elements out', () => {
    const v = read([make('shape', { locked: true })])!;
    expect(v.has('stroke')).toBe(false);
  });
});

describe('linkFrom', () => {
  it('completes what people type', () => {
    expect(linkFrom('example.com/a')).toBe('https://example.com/a');
    expect(linkFrom(' http://example.com ')).toBe('http://example.com/');
    expect(linkFrom('name@example.com')).toBe('mailto:name@example.com');
  });

  it('refuses everything that is not a page or a mailbox', () => {
    for (const bad of ['', 'hello', 'javascript:alert(1)', 'data:text/html,x', 'file:///c:/x', 'java\nscript:alert(1)']) expect(linkFrom(bad), bad).toBeNull();
  });
});
