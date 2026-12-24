'use client';

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type RefObject } from 'react';
import { center, rotate } from '@/engine/geometry';
import { drawAngle, opsFor, textBlock, type RenderCtx, type TextBlock } from '@/engine/render';
import { haloWidth } from '@/engine/render/paint';
import { textDir } from '@/engine/text';
import type { Box, El, Op, Pt } from '@/engine/types';
import { useI18n } from '@/i18n';
import { fitted } from './actions/sizing';
import { useEditor, useEditorApi } from './context';
import { renderCtx } from './paint/context';
import { getEl, type EditingTarget, type TextField } from './store';
import { cellBelow, readField, withMilestone, withRow, writeField } from './tools/text-fields';
import { fieldsOf, oneLine } from './tools/text-target';
import styles from './TextEditor.module.css';

/** The input that lies over a text of the board while it is being typed. */
export function TextEditor({ board }: { board: RefObject<HTMLElement | null> }) {
  const { editing, mode } = useEditor((s) => ({ editing: s.editing, mode: s.mode }));
  const target = mode === 'edit' ? editing : null;
  /** The board showed its focus ring when the typing began, so somebody works with the keyboard. */
  const byKeys = useRef(false);

  // The input takes the focus away with it. Without a way back the next Tab would start at the top of the page.
  const open = !!target;
  useEffect(() => {
    if (open) return;
    if (byKeys.current && document.activeElement === document.body) board.current?.focus({ preventScroll: true });
    byKeys.current = false;
  }, [open, board]);

  const opening = () => {
    byKeys.current ||= !!board.current?.matches(':focus-visible');
  };
  return target && <Field key={`${target.id} ${target.field} ${target.item ?? ''}`} target={target} onOpen={opening} />;
}

/** Phones zoom the page when a smaller text gets the focus. */
const LEAST_FONT = 16;
/** Room around the lines, in units of the font size, for letters that reach out of them. */
const ROOM = 0.6;
/** Smaller than this nobody can check what they are typing. */
const READABLE = 9;
const COMFORTABLE = 14;

const NAMES: Record<TextField, [ar: string, en: string]> = {
  title: ['العنوان', 'Title'],
  body: ['التفاصيل', 'Details'],
  tag: ['وسم الملاحظة', 'Note tag'],
  text: ['النص', 'Text'],
  label: ['نص الخط', 'Line label'],
  badge: ['نص الشارة', 'Badge text'],
  cell: ['نص الخلية', 'Cell text'],
};

/** Shown in fields that would otherwise be an invisible empty spot. */
const HINTS: Partial<Record<TextField, [ar: string, en: string]>> = { body: ['تفاصيل', 'Details'], tag: ['وسم', 'Tag'] };

function Field({ target, onOpen }: { target: EditingTarget; onOpen: () => void }) {
  const editor = useEditorApi();
  const { t } = useI18n();
  const input = useRef<HTMLTextAreaElement>(null);
  const typed = useRef(false);
  const { el, camera, viewLang: lang, theme } = useEditor((s) => ({ el: getEl(s, target.id), camera: s.camera, viewLang: s.viewLang, theme: s.theme, settings: s.settings }));
  // A box never gets smaller than it was when its text was opened.
  const [least] = useState(el?.h);

  const ctx = { ...renderCtx(editor.getState()), hide: null };
  const text = el && readField(el, target, lang);
  const block = el && textBlock(el, target, ctx);
  const look = useLook(el, target, ctx, theme);

  const opening = useRef(onOpen);
  useLayoutEffect(() => {
    const field = input.current;
    if (!field) return;
    opening.current();
    field.focus({ preventScroll: true });
    // Moving through a table replaces what is there, like in a spreadsheet; elsewhere people add to it.
    if (target.field === 'cell') field.select();
    else field.setSelectionRange(field.value.length, field.value.length);
    enlarge(editor, target);
  }, [editor, target]);

  const height = block?.box.h;
  // Text that does not wrap gets longer without ever getting higher.
  const loose = !!el && !wraps(el, target);
  const width = loose && block ? block.layout.w : 0;
  useLayoutEffect(() => {
    const show = () => input.current && reveal(editor, input.current, typed.current, loose);
    show();
    const { visualViewport } = window;
    visualViewport?.addEventListener('resize', show);
    return () => visualViewport?.removeEventListener('resize', show);
  }, [editor, height, width, loose]);

  if (!el || !text || !block) return null;

  const leave = () => {
    if (editor.getState().editing === target) editor.getState().set({ editing: null });
  };

  const write = (value: string) => {
    const s = editor.getState();
    const now = getEl(s, target.id);
    if (!now) return;
    const clean = oneLine(target) ? value.replace(/\s*\n\s*/g, ' ') : value;
    typed.current = true;
    s.begin();
    s.put([fitted(writeField(now, target, lang, clean), lang, renderCtx(s), least)]);
  };

  const go = (next: EditingTarget | null | undefined) => {
    if (next) editor.getState().set({ editing: next });
    else leave();
  };

  /** The text before or after this one. Behind the last cell of a table a new row begins, and behind the last milestone a new one. */
  const step = (by: 1 | -1) => {
    const list = fieldsOf(el);
    const i = list.findIndex((f) => f.field === target.field && f.item === target.item);
    const add = (bigger: El, item: string) => {
      const s = editor.getState();
      s.begin();
      s.put([bigger]);
      go({ id: el.id, field: el.type === 'table' ? 'cell' : 'title', item });
    };
    if (by === 1 && i === list.length - 1) {
      if (el.type === 'table') return add(withRow(el), `${el.rows.length},0`);
      if (el.type === 'timeline') {
        const next = withMilestone(el, el.items.at(-1)?.id ?? null);
        // Narrower milestones may need more lines.
        return add(fitted(next.el, lang), next.id);
      }
    }
    go(i < 0 ? null : list[i + by]);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    // While an input method is composing, these keys belong to it. 229 is how older ones say so.
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    const mod = e.ctrlKey || e.metaKey;
    if (e.key === 'Escape' || (e.key === 'Enter' && mod)) leave();
    else if (e.key === 'Tab') step(e.shiftKey ? -1 : 1);
    else if (e.key === 'Enter' && !e.shiftKey && el.type === 'table') go(cellBelow(el, target));
    else if (e.key === 'Enter' && oneLine(target)) leave();
    else return;
    e.preventDefault();
  };

  const hint = HINTS[target.field];
  return (
    <textarea
      ref={input}
      className={styles.field}
      style={{ ...place(el, block, camera, wraps(el, target), drawAngle(el, lang)), ...look }}
      rows={1}
      value={text.own}
      placeholder={text.other || (hint && (lang === 'ar' ? hint[0] : hint[1]))}
      dir={textDir(text.own || text.other, lang)}
      // The typewriter font of a browser depends on the language, but the lines have to break like the drawn ones.
      lang={block.font.includes('monospace') ? '' : lang}
      aria-label={t(...NAMES[target.field])}
      spellCheck={false}
      autoComplete="off"
      enterKeyHint={oneLine(target) ? 'done' : el.type === 'table' ? 'next' : 'enter'}
      onChange={(e) => write(e.target.value)}
      onKeyDown={onKeyDown}
      // Another window taking the focus is not the end of the text.
      onBlur={() => document.hasFocus() && leave()}
      // The browser scrolls towards the caret, but the lines are always all in view.
      onScroll={(e) => e.currentTarget.scrollTo(0, 0)}
    />
  );
}

let ruler: CanvasRenderingContext2D | null = null;

/** Where a browser puts the baseline in a line of an input: it rounds the space above the letters down to whole pixels. */
function baseline(font: string, lineHeight: number): number {
  ruler ??= document.createElement('canvas').getContext('2d')!;
  ruler.font = font;
  const { fontBoundingBoxAscent: up, fontBoundingBoxDescent: down } = ruler.measureText('x');
  return Math.floor((lineHeight - up - down) / 2) + up;
}

const wraps = (el: El, { field }: EditingTarget) => !(field === 'badge' || el.type === 'frame' || (el.type === 'text' && el.autoWidth));

function place(el: El, { box, layout, size, font, weight, anchor }: TextBlock, camera: { x: number; y: number; z: number }, wrap: boolean, angle: number): CSSProperties {
  // Layout happens at a size phones accept; the transform brings it back.
  const k = Math.max(1, LEAST_FONT / size);
  // Whole pixels: browsers move the text of an input to the nearest one.
  const padding = Math.round(size * ROOM * k);
  const room = padding / k;
  // A hair more than the renderer uses, so that rounding never breaks a line that it keeps. Without wrapping, space to type into.
  const w = wrap ? Math.max(box.w, size) + 0.4 : Math.max(layout.w, size) + size * 3;
  const x = anchor === 'left' ? box.x : anchor === 'right' ? box.x + box.w - w : box.x + (box.w - w) / 2;
  const lift = layout.ascent - baseline(`${weight} ${size * k}px ${font}`, layout.lineH * k) / k;
  const corner: Pt = rotate({ x: x - room, y: box.y - room + lift }, center(el), el.type === 'line' ? 0 : angle);
  return {
    width: w * k,
    height: Math.max(layout.h, layout.lineH) * k,
    padding,
    fontFamily: font,
    fontSize: size * k,
    fontWeight: weight,
    lineHeight: `${layout.lineH * k}px`,
    textAlign: anchor,
    whiteSpace: wrap ? 'pre-wrap' : 'pre',
    transform: `translate(${(corner.x - camera.x) * camera.z}px, ${(corner.y - camera.y) * camera.z}px) rotate(${angle}rad) scale(${camera.z / k})`,
  };
}

/* ------------------------------------------------------------------- look */

type TextOp = Extract<Op, { t: 'text' }>;

/** Colour and halo, taken from the renderer: what is drawn with this text and not without it. */
function useLook(el: El | undefined, target: EditingTarget, ctx: RenderCtx, theme: string): CSSProperties {
  // Typing does not change the look, so it is enough to ask again when the style changes.
  const key = el && [theme, el.stroke, el.fill, el.fillStyle, 'status' in el && el.status].join();
  const [first] = useState(target);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the element and the context change with every letter
  return useMemo(() => (el ? lookOf(el, first, ctx) : {}), [key, first]);
}

function lookOf(el: El, target: EditingTarget, ctx: RenderCtx): CSSProperties {
  const probe = writeField(el, target, ctx.lang, 'ا');
  const texts = (hide: RenderCtx['hide']) => opsFor(probe, { ...ctx, hide }).filter((op): op is TextOp => op.t === 'text');
  const keyOf = (op: TextOp) => `${op.x} ${op.y} ${op.s}`;
  const others = new Set(texts(target).map(keyOf));
  const op = texts(null).find((o) => !others.has(keyOf(o)));
  if (!op) return {};
  return { color: op.fill, caretColor: op.fill, WebkitTextStroke: op.halo ? `${haloWidth(op.size) * Math.max(1, LEAST_FONT / op.size)}px ${op.halo}` : undefined };
}

/* ---------------------------------------------------------------- staying in view */

type EditorApi = ReturnType<typeof useEditorApi>;

/** Comes closer when the text would be too small to read. */
function enlarge(editor: EditorApi, target: EditingTarget) {
  const s = editor.getState();
  const el = getEl(s, target.id);
  const block = el && textBlock(el, target, renderCtx(s));
  if (!block || block.size * s.camera.z >= READABLE) return;
  const c = center(el.type === 'line' ? block.box : (el as Box));
  s.zoomAt(COMFORTABLE / (block.size * s.camera.z), { x: (c.x - s.camera.x) * s.camera.z, y: (c.y - s.camera.y) * s.camera.z });
}

/**
 * Moves the board when the text is under the keyboard of a phone or outside the
 * window. Of a text that does not fit, its beginning is shown, and while
 * somebody is typing at its end, that end.
 */
function reveal(editor: EditorApi, field: HTMLTextAreaElement, typed: boolean, loose: boolean) {
  const vv = window.visualViewport;
  const r = field.getBoundingClientRect();
  const margin = 12;
  const area = { l: vv?.offsetLeft ?? 0, t: vv?.offsetTop ?? 0, w: vv?.width ?? window.innerWidth, h: vv?.height ?? window.innerHeight };
  const atEnd = typed && field.selectionEnd === field.value.length;
  /** Distance to move. `far`: when it does not fit, the right or lower edge counts instead of the left or upper one. */
  const off = (from: number, to: number, lo: number, hi: number, far: boolean) => {
    if (to - from > hi - lo) return far ? to - hi : from - lo;
    return from < lo ? from - lo : to > hi ? to - hi : 0;
  };
  const dx = off(r.left, r.right, area.l + margin, area.l + area.w - margin, (atEnd && loose) !== (field.dir === 'rtl'));
  const dy = off(r.top, r.bottom, area.t + margin, area.t + area.h - margin, atEnd);
  if (!dx && !dy) return;
  const { camera: c, setCamera } = editor.getState();
  setCamera({ x: c.x + dx / c.z, y: c.y + dy / c.z, z: c.z });
}
