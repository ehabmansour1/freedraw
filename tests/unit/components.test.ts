import type { KeyboardEvent } from 'react';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { headsFor } from '@/components/menu-focus';
import { OpNodes } from '@/components/OpNodes';
import { stepOf } from '@/components/roving';
import { confirmDialog, dismiss, messages, toast } from '@/components/toast';
import { findLabel } from '@/components/typeahead';
import type { Op } from '@/engine/types';

describe('findLabel', () => {
  const labels = ['فتح', 'نسخ الرابط', 'إظهار الشبكة', 'الجذب للمحاذاة', 'Export PNG', 'حذف'];

  it('finds Arabic labels by their first letters', () => {
    expect(findLabel(labels, 'ن', 0)).toBe(1);
    expect(findLabel(labels, 'حذ', 0)).toBe(5);
  });
  it('does not care which alef is typed', () => {
    expect(findLabel(labels, 'اظ', 0)).toBe(2);
    expect(findLabel(labels, 'أظ', 0)).toBe(2);
  });
  it('accepts a word without its article', () => {
    expect(findLabel(labels, 'ج', 0)).toBe(3);
    expect(findLabel(labels, 'الج', 0)).toBe(3);
  });
  it('forgives the wrong keyboard layout, both ways', () => {
    expect(findLabel(labels, 'p`', 0)).toBe(5);
    expect(findLabel(labels, 'ث', 0)).toBe(4);
  });
  it('starts at the given item, goes round and gives up quietly', () => {
    expect(findLabel(['اسم', 'اسم آخر'], 'ا', 1)).toBe(1);
    expect(findLabel(labels, 'ف', 3)).toBe(0);
    expect(findLabel(labels, '7', 0)).toBe(-1);
    expect(findLabel([], 'ا', 0)).toBe(-1);
  });
});

describe('stepOf', () => {
  afterEach(() => vi.unstubAllGlobals());
  const press = (key: string, direction: 'rtl' | 'ltr', at = 1, axis: 'row' | 'both' = 'row') => {
    vi.stubGlobal('getComputedStyle', () => ({ direction }));
    return stepOf({ key, currentTarget: {} } as KeyboardEvent<HTMLElement>, at, 3, axis);
  };

  it('moves on with the left arrow in Arabic and the right arrow in English', () => {
    expect(press('ArrowLeft', 'rtl')).toBe(2);
    expect(press('ArrowRight', 'rtl')).toBe(0);
    expect(press('ArrowRight', 'ltr')).toBe(2);
    expect(press('ArrowLeft', 'ltr')).toBe(0);
  });
  it('goes round at the ends', () => {
    expect(press('ArrowLeft', 'rtl', 2)).toBe(0);
    expect(press('ArrowRight', 'rtl', 0)).toBe(2);
  });
  it('uses up and down only where they make sense', () => {
    expect(press('ArrowDown', 'rtl')).toBe(-1);
    expect(press('ArrowDown', 'rtl', 1, 'both')).toBe(2);
    expect(press('a', 'rtl')).toBe(-1);
  });
});

describe('headsFor', () => {
  const sub = (left: number, right: number) =>
    ({ getBoundingClientRect: () => ({ left, right, top: 100, bottom: 300 }) }) as HTMLElement;

  it('keeps a submenu on the left open while the pointer goes there', () => {
    expect(headsFor(sub(0, 200), { x: 300, y: 110 }, { x: 260, y: 160 })).toBe(true);
    expect(headsFor(sub(0, 200), { x: 300, y: 110 }, { x: 300, y: 160 })).toBe(false);
    expect(headsFor(sub(0, 200), { x: 300, y: 110 }, { x: 340, y: 130 })).toBe(false);
  });
  it('works the same way to the right', () => {
    expect(headsFor(sub(400, 600), { x: 300, y: 110 }, { x: 340, y: 160 })).toBe(true);
    expect(headsFor(sub(400, 600), { x: 300, y: 110 }, { x: 290, y: 190 })).toBe(false);
  });
  it('does not apply to a submenu under its item', () => {
    expect(headsFor(sub(200, 400), { x: 300, y: 90 }, { x: 300, y: 120 })).toBe(false);
  });
});

describe('messages', () => {
  afterEach(() => messages.get().toasts.forEach((x) => dismiss(x.id)));

  it('replaces a repeated message and keeps the last three', () => {
    toast('أ');
    toast('أ');
    expect(messages.get().toasts).toHaveLength(1);
    toast('ب');
    toast('ج');
    toast('د');
    expect(messages.get().toasts.map((x) => x.message)).toEqual(['ب', 'ج', 'د']);
  });
  it('returns a function that removes the message', () => {
    toast('حُفظ')();
    expect(messages.get().toasts).toHaveLength(0);
  });
  it('asks one question at a time and answers each', async () => {
    const q = { title: 'حذف؟', text: '', confirm: 'حذف' };
    const first = confirmDialog(q);
    const second = confirmDialog(q);
    messages.get().questions[0].answer(true);
    messages.get().questions[0].answer(false);
    await expect(first).resolves.toBe(true);
    await expect(second).resolves.toBe(false);
    expect(messages.get().questions).toHaveLength(0);
  });
});

describe('OpNodes', () => {
  const html = (op: Op) => renderToStaticMarkup(createElement('svg', null, createElement(OpNodes, { ops: [op], uid: 'u' })));
  const text = { t: 'text', x: 1, y: 2, size: 20, font: 'Tajawal', fill: '#1e1e1e' } as const;

  it('anchors text on the side the renderer asked for, in both directions', () => {
    expect(html({ ...text, s: 'مرحبا', anchor: 'right', dir: 'rtl' })).toContain('text-anchor="start"');
    expect(html({ ...text, s: 'مرحبا', anchor: 'left', dir: 'rtl' })).toContain('text-anchor="end"');
    expect(html({ ...text, s: 'hello', anchor: 'left', dir: 'ltr' })).toContain('text-anchor="start"');
    expect(html({ ...text, s: 'hello', anchor: 'right', dir: 'ltr' })).toContain('text-anchor="end"');
  });
  it('writes text as text, never as markup', () => {
    expect(html({ ...text, s: '<image onerror=x>', anchor: 'left', dir: 'ltr' })).toContain('&lt;image onerror=x&gt;');
  });
  it('clips a fill with its outline', () => {
    const out = html({ t: 'path', d: 'M0 0 L9 9', stroke: '#000000', sw: 2, clip: 'M0 0 L5 0 L5 5 Z' });
    expect(out).toContain('<clipPath id="u-0"><path d="M0 0 L5 0 L5 5 Z">');
    expect(out).toContain('clip-path="url(#u-0)"');
  });
});
