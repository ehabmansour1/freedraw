import { describe, expect, it } from 'vitest';
import { bi } from '@/engine/theme';
import { connect, makeEl, pasteText, selectAll } from '@/editor/actions';
import { jsonInHtml, payloadOf } from '@/editor/clipboard/payload';
import { tableFields, tableFromText } from '@/editor/clipboard/table';
import { listItems, looksLikeList } from '@/editor/clipboard/words';
import { createEditor, els } from '@/editor/store';

const board = () => createEditor(undefined, { viewport: { w: 1000, h: 800 } });
const types = (e: ReturnType<typeof board>) => els(e.getState()).map((el) => el.type);

describe('lists', () => {
  it('drops bullets and numbers, Arabic ones too', () => {
    expect(listItems('- أول\r\n• ثانٍ\n٣) ثالث\n4. رابع\n[x] خامس\n\n')).toEqual(['أول', 'ثانٍ', 'ثالث', 'رابع', 'خامس']);
  });

  it('keeps numbers that belong to the words', () => {
    expect(listItems('2026 خطة العام\n3.5 مليون')).toEqual(['2026 خطة العام', '3.5 مليون']);
  });

  it('tells a list from a letter', () => {
    expect(looksLikeList(['طلب', 'مراجعة'])).toBe(true);
    expect(looksLikeList(['طلب'])).toBe(false);
    expect(looksLikeList(['قصير', 'نص طويل '.repeat(20)])).toBe(false);
  });
});

describe('tables from text', () => {
  it('reads tabs, quoted line breaks and quotes', () => {
    expect(tableFromText('البند\tالمدة\n"سطر\nآخر"\t"5 ""أيام"""\n')).toEqual([['البند', 'المدة'], ['سطر\nآخر', '5 "أيام"']]);
  });

  it('cuts empty edges and fills short rows', () => {
    expect(tableFromText('\t\t\n\tأ\tب\n\tج\n')).toEqual([['أ', 'ب'], ['ج', '']]);
    expect(tableFromText('بلا أعمدة')).toBeNull();
  });

  it('takes a first row of words as the heading, but not one with numbers', () => {
    expect(tableFields([['البند', 'العدد'], ['قلم', '12']], 'ar', 'hand').header).toBe(true);
    expect(tableFields([['قلم', '12'], ['ورق', '٣']], 'ar', 'hand').header).toBe(false);
  });
});

describe('our own format', () => {
  it('travels inside HTML with every text as plain words', () => {
    const e = board();
    const { put } = e.getState();
    const [a, b] = [makeEl(e, 'shape', { x: 0, y: 0, w: 100, h: 60 }, { title: bi('طلب <1>') }), makeEl(e, 'shape', { x: 300, y: 0, w: 100, h: 60 }, { title: bi('اعتماد') })];
    put([a, b]);
    connect(e, a.id, b.id);
    selectAll(e);
    const p = payloadOf(e.getState())!;
    const scene = JSON.parse(jsonInHtml(p.html)!);
    expect(scene.elements).toHaveLength(3);
    expect(scene.format).toBe('freedraw');
    expect(p.text).toContain('طلب <1>');
    expect(p.html).not.toContain('<1>');
  });

  it('is nothing without a selection', () => {
    expect(payloadOf(board().getState())).toBeNull();
    expect(jsonInHtml('<p>نص</p>')).toBeNull();
  });
});

describe('pasting words', () => {
  it('makes one text, notes in reading order, or a table', async () => {
    const e = board();
    await pasteText(e, 'جملة واحدة', { x: 0, y: 0 });
    expect(types(e)).toEqual(['text']);
    await pasteText(e, '1. أول\n2. ثانٍ\n3. ثالث', { x: 0, y: 500 });
    const notes = els(e.getState()).filter((el) => el.type === 'note');
    expect(notes).toHaveLength(3);
    expect(notes[0].x).toBeGreaterThan(notes[1].x);
    e.getState().undo();
    expect(types(e)).toEqual(['text']);
    await pasteText(e, 'أ\tب\nج\tد', { x: 0, y: 900 });
    expect(types(e)).toEqual(['text', 'table']);
  });

  it('turns an address into a link', async () => {
    const e = board();
    await pasteText(e, 'https://example.com/plan', { x: 0, y: 0 });
    expect(els(e.getState())[0].link).toBe('https://example.com/plan');
  });
});
