import { boundsOf, unionBox } from '@/engine/geometry';
import type { Box, El } from '@/engine/types';
import { els, getEl, newId, selected, type Editor, type EditorState } from '../store';
import { makeEl } from './make';
import { hangs, homesOf, linesAfter, movingSet, moveAll, outermost, rehomed, resolver, sharedHome, unitsOf, wholeGroups, type Unit } from './units';

/** Placing, ordering and grouping what is selected. Each function is one undo step. */

export type AlignTo = 'start' | 'center' | 'end' | 'top' | 'middle' | 'bottom';

/** Units of the selection that can be moved around: nothing locked, no lines that hang between shapes. */
function loose(s: EditorState): Unit[] {
  const resolve = resolver(s);
  const chosen = selected(s);
  // The content of a selected frame moves with it and has no turn of its own.
  const frames = new Set(chosen.filter((el) => el.type === 'frame' && !el.locked).map((el) => el.id));
  return unitsOf(s, chosen.filter((el) => !el.locked && !hangs(el, resolve) && !homesOf(el, resolve).some((id) => frames.has(id))));
}

/** Moves whole units, each by its own distance. */
function shift(editor: Editor, moves: { unit: Unit; dx: number; dy: number }[]) {
  const s = editor.getState();
  const resolve = resolver(s);
  const next: El[] = [];
  for (const { unit, dx, dy } of moves) {
    if (Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6) continue;
    const set = movingSet(s, unit.els.map((el) => el.id));
    next.push(...moveAll([...set].map((id) => getEl(s, id)!), dx, dy, resolve));
  }
  s.put(rehomed(s, next));
}

/** Start is the side where reading starts: the right one while the board is seen in Arabic. */
export function align(editor: Editor, to: AlignTo) {
  const s = editor.getState();
  const units = loose(s);
  if (units.length < 2) return;
  const all = unionBox(units[0].box, ...units.slice(1).map((u) => u.box));
  const right = (to === 'start') === (s.viewLang === 'ar');
  shift(editor, units.map((unit) => {
    const b = unit.box;
    switch (to) {
      case 'start':
      case 'end':
        return { unit, dx: right ? all.x + all.w - b.x - b.w : all.x - b.x, dy: 0 };
      case 'center':
        return { unit, dx: all.x + all.w / 2 - b.x - b.w / 2, dy: 0 };
      case 'top':
        return { unit, dx: 0, dy: all.y - b.y };
      case 'middle':
        return { unit, dx: 0, dy: all.y + all.h / 2 - b.y - b.h / 2 };
      case 'bottom':
        return { unit, dx: 0, dy: all.y + all.h - b.y - b.h };
    }
  }));
}

/** Equal gaps between neighbours; the first and the last stay where they are. */
export function distribute(editor: Editor, axis: 'x' | 'y') {
  const size = axis === 'x' ? 'w' : 'h';
  const units = loose(editor.getState()).sort((a, b) => a.box[axis] + a.box[size] / 2 - b.box[axis] - b.box[size] / 2);
  if (units.length < 3) return;
  const from = Math.min(...units.map((u) => u.box[axis]));
  const to = Math.max(...units.map((u) => u.box[axis] + u.box[size]));
  const gap = (to - from - units.reduce((sum, u) => sum + u.box[size], 0)) / (units.length - 1);
  let at = from;
  shift(editor, units.map((unit) => {
    const by = at - unit.box[axis];
    at += unit.box[size] + gap;
    return { unit, dx: axis === 'x' ? by : 0, dy: axis === 'y' ? by : 0 };
  }));
}

/** Units that overlap in height stand in the same row. */
function rowsOf(units: Unit[]): Unit[][] {
  const rows: { units: Unit[]; box: Box }[] = [];
  for (const unit of [...units].sort((a, b) => a.box.y - b.box.y)) {
    const row = rows[rows.length - 1];
    const middle = unit.box.y + unit.box.h / 2;
    if (row && middle < row.box.y + row.box.h) {
      row.units.push(unit);
      row.box = unionBox(row.box, unit.box);
    } else rows.push({ units: [unit], box: unit.box });
  }
  return rows.map((r) => r.units);
}

const GAP = { least: 24, usual: 40, most: 80 };

/** The usual distance between neighbours now, so that a tidy board keeps its density. */
function gapOf(list: [from: number, size: number][]): number {
  const gaps = list.slice(1).map(([from], i) => from - list[i][0] - list[i][1]).filter((g) => g > 0).sort((a, b) => a - b);
  const middle = gaps[gaps.length >> 1] ?? GAP.usual;
  return Math.round(Math.min(GAP.most, Math.max(GAP.least, middle)));
}

/** Puts things into even rows and columns, keeping their reading order. */
export function tidy(editor: Editor) {
  const s = editor.getState();
  const units = loose(s);
  if (units.length < 2) return;
  const rtl = s.viewLang === 'ar';
  /** Distance from the side where reading starts. */
  const lead = (b: Box) => (rtl ? -(b.x + b.w) : b.x);
  const rows = rowsOf(units).map((row) => row.sort((a, b) => lead(a.box) - lead(b.box)));
  const columns = Math.max(...rows.map((r) => r.length));
  const widths = Array.from({ length: columns }, (_, c) => Math.max(...rows.map((r) => r[c]?.box.w ?? 0)));
  const heights = rows.map((r) => Math.max(...r.map((u) => u.box.h)));
  const wide = rows.reduce((a, b) => (b.length > a.length ? b : a));
  const gapX = gapOf(wide.map((u) => [lead(u.box), u.box.w]));
  const gapY = gapOf(rows.map((r, i) => [Math.min(...r.map((u) => u.box.y)), heights[i]]));
  const start = Math.min(...units.map((u) => lead(u.box)));
  let y = Math.min(...units.map((u) => u.box.y));
  shift(editor, rows.flatMap((row, i) => {
    let at = start;
    const moves = row.map((unit, c) => {
      const from = at + (widths[c] - unit.box.w) / 2;
      at += widths[c] + gapX;
      return { unit, dx: (rtl ? -1 : 1) * (from - lead(unit.box)), dy: y + (heights[i] - unit.box.h) / 2 - unit.box.y };
    });
    y += heights[i] + gapY;
    return moves;
  }));
}

/** Moves the selection by world units. */
export function nudge(editor: Editor, dx: number, dy: number) {
  const s = editor.getState();
  const ids = movingSet(s, s.selection);
  s.put(rehomed(s, moveAll([...ids].map((id) => getEl(s, id)!), dx, dy, resolver(s))));
}

/* ------------------------------------------------------------------ groups */

/** Adds the other members of every group that `ids` touch. */
export function expandGroups(editor: Editor, ids: string[]): string[] {
  const s = editor.getState();
  const groups = new Set(ids.flatMap((id) => getEl(s, id)?.groups.at(-1) ?? []));
  if (!groups.size) return ids;
  const out = new Set(ids);
  for (const el of els(s)) if (el.groups.length && groups.has(el.groups[el.groups.length - 1])) out.add(el.id);
  return [...out];
}

export function group(editor: Editor) {
  const s = editor.getState();
  const list = selected(s).filter((el) => !el.locked);
  if (unitsOf(s, list).length < 2) return;
  const whole = wholeGroups(s, list);
  const id = newId();
  s.patch(list.map((el) => el.id), (el) => {
    // Inside a group that is only partly selected, the new one goes under it.
    const at = el.groups.findIndex((g, i) => !whole.has(g) && el.groups.slice(i).every((o) => !whole.has(o)));
    const cut = at < 0 ? el.groups.length : at;
    return { groups: [...el.groups.slice(0, cut), id, ...el.groups.slice(cut)] };
  });
}

/** Takes the outermost layer of grouping away. */
export function ungroup(editor: Editor) {
  const s = editor.getState();
  const list = selected(s).filter((el) => !el.locked);
  const whole = wholeGroups(s, list);
  s.patch(list.map((el) => el.id), (el) => {
    const gone = outermost(el, whole);
    return gone ? { groups: el.groups.filter((g) => g !== gone) } : null;
  });
}

/* -------------------------------------------------------------- the others */

export function selectAll(editor: Editor) {
  const s = editor.getState();
  s.select(els(s).filter((el) => !el.locked).map((el) => el.id));
}

/** Locks everything selected, or unlocks it when all of it is locked already. */
export function toggleLock(editor: Editor) {
  const s = editor.getState();
  const list = selected(s);
  const locked = !list.every((el) => el.locked);
  s.patch(list.map((el) => el.id), (el) => (el.locked === locked ? null : { locked }));
}

const FRAME_PAD = 32;
const FRAME_HEAD = 56;

/** Draws a frame around the selection and opens its title. */
export function wrapInFrame(editor: Editor) {
  const s = editor.getState();
  const resolve = resolver(s);
  const chosen = selected(s);
  const frames = new Set(chosen.filter((el) => el.type === 'frame').map((el) => el.id));
  // A chosen frame comes in as a whole, and what is in it stays in it.
  const list = chosen.filter((el) => !homesOf(el, resolve).some((id) => frames.has(id)));
  const box = boundsOf(list, resolve);
  if (!box) return;
  const frame = makeEl(editor, 'frame', {
    x: box.x - FRAME_PAD, y: box.y - FRAME_HEAD, w: box.w + FRAME_PAD * 2, h: box.h + FRAME_HEAD + FRAME_PAD,
  });
  // On a slide, the new frame becomes a part of the slide.
  const shapes = list.filter((el) => el.type !== 'line');
  const home = sharedHome(shapes.length ? shapes : list, resolve);
  s.begin();
  s.put([{ ...frame, frame: home }, ...list.map((el) => ({ ...el, frame: frame.id }))]);
  s.put(linesAfter(editor.getState(), list.map((el) => el.id)));
  // Frames are paper under their content.
  s.reorder([frame.id], home ? { above: home } : 'back');
  s.end();
  s.select([frame.id]);
  s.set({ editing: { id: frame.id, field: 'title' } });
}
