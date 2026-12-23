import { describe, expect, it } from 'vitest';
import { bi } from '@/engine/theme';
import { normalizeSearch } from '@/engine/text';
import { replaceIn, searchBoard, snippet } from '@/editor/ui/panels/search/find';
import { rank, score } from '@/editor/ui/panels/palette/rank';
import { findAll, fold, replaceAll } from '@/editor/ui/panels/shared/fold';
import { frame, note, shape, table } from '@/editor/ui/panels/shared/make';
import { mapTexts, nameOf, textsOf } from '@/editor/ui/panels/shared/texts';

const box = (x: number, y: number) => ({ x, y, w: 200, h: 80 });

describe('finding Arabic text', () => {
  it('folds like the search of the engine', () => {
    for (const s of ['أهلًا  وسهلًا', 'المُدِيرَة', 'إلى الأمام\nثم آخر', 'مـــدرسة', '٣ طلبات', 'Résumé FINAL', 'ﻻ شيء']) expect(fold(s).s.trim()).toBe(normalizeSearch(s));
  });

  it('knows which characters of the original matched', () => {
    const text = 'راجعِ المُدِيرَةَ اليوم';
    const [range] = findAll(text, 'المديره');
    expect(text.slice(range.from, range.to)).toBe('المُدِيرَةَ');
    expect(findAll('طلب وطلب وطلب', 'طلب')).toHaveLength(3);
    expect(findAll('طلب', '  ')).toEqual([]);
  });

  it('replaces the match and nothing around it', () => {
    expect(replaceAll('أرسل الطَلب، ثم راجع الطلب.', 'الطلب', 'الملف')).toBe('أرسل الملف، ثم راجع الملف.');
    expect(replaceAll('aaa', 'aa', 'b')).toBe('ba');
    expect(replaceAll('Total: 5', 'total', '$&')).toBe('$&: 5');
  });

  it('cuts a snippet between words', () => {
    const text = `${'كلمة '.repeat(20)}الهدف${' كلمة'.repeat(20)}`;
    const [range] = findAll(text, 'الهدف');
    const s = snippet(text, range);
    expect(s.hit).toBe('الهدف');
    expect(s.before).toMatch(/^…كلمة/);
    expect(s.after).toMatch(/كلمة…$/);
  });
});

describe('texts of elements', () => {
  const el = shape(box(0, 0), { title: bi('مراجعة', 'Review'), badge: { status: 'done', text: bi('اليوم', 'today'), pos: 'te' } });

  it('visits every text and keeps untouched elements', () => {
    expect(textsOf(el).map((b) => b.text)).toEqual(expect.arrayContaining(['مراجعة', 'Review', 'اليوم', 'today']));
    expect(mapTexts(el, (t) => t)).toBe(el);
    const next = mapTexts(el, (t, lang) => (lang === 'en' ? t.toUpperCase() : t));
    expect(next).toMatchObject({ title: { ar: 'مراجعة', en: 'REVIEW' }, badge: { text: { en: 'TODAY' } } });
    const grid = table(box(0, 0), { cells: [[bi('أ', 'a'), bi('ب', 'b')]], cols: [100, 100], rows: [40] });
    expect(mapTexts(grid, (t) => (t === 'b' ? 'c' : t))).toMatchObject({ cells: [[{ en: 'a' }, { en: 'c' }]] });
  });

  it('names an element in one line', () => {
    expect(nameOf(note(box(0, 0), { title: bi('سطر\nآخر') }), 'ar')).toBe('سطر آخر');
    expect(nameOf(shape(box(0, 0)), 'ar')).toBe('');
  });
});

describe('searching the board', () => {
  const right = shape(box(600, 0), { title: bi('طلب جديد', 'New request') });
  const left = shape(box(0, 10), { title: bi('طلب قديم', 'Old request') });
  const below = frame(box(0, 400), bi('ملاحظات', 'request notes'));
  const els = [below, left, right];

  it('walks in the reading direction of the board', () => {
    expect(searchBoard(els, 'طلب', 'ar').map((m) => m.id)).toEqual([right.id, left.id]);
    expect(searchBoard(els, 'request', 'en').map((m) => m.id)).toEqual([left.id, right.id, below.id]);
  });

  it('says when only the hidden language matches', () => {
    expect(searchBoard(els, 'notes', 'ar')).toMatchObject([{ id: below.id, hiddenIn: 'en' }]);
    expect(searchBoard(els, 'notes', 'en')).toMatchObject([{ id: below.id, hiddenIn: null }]);
    expect(searchBoard(els, ' ', 'ar')).toEqual([]);
  });

  it('replaces everywhere but in locked elements', () => {
    const changed = replaceIn([...els, { ...right, id: 'locked', locked: true }], 'طلب', 'ملف', 'ar');
    expect(changed.map((e) => nameOf(e, 'ar'))).toEqual(['ملف قديم', 'ملف جديد']);
  });
});

describe('command palette', () => {
  const grid = { title: bi('الورقة: مربعات', 'Paper: squares'), keywords: 'شبكة grid' };
  const exports = { title: bi('تصدير', 'Export'), keywords: 'حفظ png' };
  const picture = { title: bi('نسخ كصورة', 'Copy as picture'), keywords: 'تصدير' };

  it('finds words of both languages in any order, with or without the article', () => {
    expect(score('grid', grid, 'ar')).toBeGreaterThanOrEqual(0);
    expect(score('الشبكة', grid, 'ar')).toBeGreaterThanOrEqual(0);
    expect(score('مربعات ورقة', grid, 'ar')).toBeGreaterThanOrEqual(0);
    expect(score('دائرة', grid, 'ar')).toBe(-1);
  });

  it('puts titles before keywords', () => {
    expect(rank('تصدير', [picture, grid, exports], 'ar')).toEqual([exports, picture]);
    expect(rank('', [picture, exports], 'ar')).toEqual([picture, exports]);
  });
});
