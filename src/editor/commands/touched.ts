import { create } from 'zustand';
import { center, rotate } from '@/engine/geometry';
import { layoutTimeline } from '@/engine/render/layout';
import type { El, Pt, TableEl, TimelineEl } from '@/engine/types';
import { renderCtx } from '../paint/context';
import { els, selected, type EditingTarget, type Editor, type EditorState } from '../store';
import { textAt } from '../tools/text-target';

/**
 * Which cell of a table or milestone of a timeline is meant. It is the one that
 * was pressed or typed in last, because a phone has no right click and a
 * keyboard no pointer. Without one it is the last, where most lists grow.
 */

interface Touched {
  id: string;
  /** As in EditingTarget: a milestone id, or "row,column". */
  item: string;
}

export const useTouched = create<{ at: Touched | null }>()(() => ({ at: null }));

export const touch = (id: string, item: string) => useTouched.setState({ at: { id, item } });

export type Divided = TableEl | TimelineEl;
export const isDivided = (el: El): el is Divided => el.type === 'table' || el.type === 'timeline';

/** The table or timeline whose parts the commands change: the only thing selected, and not locked. */
export function divided(s: EditorState): Divided | null {
  const list = selected(s);
  return list.length === 1 && isDivided(list[0]) && !list[0].locked ? list[0] : null;
}

const itemIn = (el: Divided) => {
  const { at } = useTouched.getState();
  return at?.id === el.id ? at.item : undefined;
};

export function cellIn(el: TableEl): { row: number; col: number } {
  const [row, col] = itemIn(el)?.split(',').map(Number) ?? [Infinity, Infinity];
  return { row: Math.min(row, el.rows.length - 1), col: Math.min(col, el.cols.length - 1) };
}

/** Index of the milestone, or -1 while the timeline has none. */
export function milestoneIn(el: TimelineEl): number {
  const item = itemIn(el);
  const at = el.items.findIndex((m) => m.id === item);
  return at < 0 ? el.items.length - 1 : at;
}

/** The text of the part that was touched last. null: none was, or it is gone. */
export function touchedText(el: El): EditingTarget | null {
  const item = isDivided(el) && itemIn(el);
  if (!item) return null;
  if (el.type === 'timeline') return el.items.some((m) => m.id === item) ? { id: el.id, field: 'title', item } : null;
  if (el.type !== 'table') return null;
  const { row, col } = cellIn(el);
  return { id: el.id, field: 'cell', item: `${row},${col}` };
}

const inside = (el: El, p: Pt) => p.x >= el.x && p.y >= el.y && p.x <= el.x + el.w && p.y <= el.y + el.h;

function itemAt(s: EditorState, el: Divided, at: Pt): string | undefined {
  if (el.type === 'table') return textAt(el, at, renderCtx(s))?.item;
  const x = rotate(at, center(el), -el.angle).x;
  const away = layoutTimeline(el, s.viewLang).xs.map((c) => Math.abs(c - x));
  return el.items[away.indexOf(Math.min(...away))]?.id;
}

/** Remembers the part under a press on the board. */
export function touchAt(s: EditorState, at: Pt) {
  const el = els(s).findLast((e): e is Divided => isDivided(e) && inside(e, rotate(at, center(e), -e.angle)));
  const item = el && itemAt(s, el, at);
  if (el && item) touch(el.id, item);
}

/** Follows presses on the board and the text that is typed. Returns the way to stop. */
export function watchTouched(editor: Editor, surface: HTMLElement): () => void {
  const onDown = (e: PointerEvent) => {
    const s = editor.getState();
    const r = surface.getBoundingClientRect();
    if (s.mode === 'edit') touchAt(s, { x: s.camera.x + (e.clientX - r.left) / s.camera.z, y: s.camera.y + (e.clientY - r.top) / s.camera.z });
  };
  surface.addEventListener('pointerdown', onDown, true);
  const stop = editor.subscribe(({ editing }, old) => {
    if (editing?.item && editing !== old.editing) touch(editing.id, editing.item);
  });
  return () => {
    surface.removeEventListener('pointerdown', onDown, true);
    stop();
  };
}
