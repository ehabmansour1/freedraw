import { smallest } from '@/editor/actions/sizing';
import { frameMembers, homesOf, linesAfter, movingSet, rehomed, resolver, withContents } from '@/editor/actions/units';
import { els, getEl, type Editor } from '@/editor/store';
import { painted } from '@/editor/ui/shell/style-values';
import { bakeLine } from '@/engine/connect';
import { center, elBox } from '@/engine/geometry';
import type { Binding, El, FrameEl, LineEl, Pt, ShapeEl } from '@/engine/types';
import { checkFields, withContent } from './content';
import { mustLieIn } from './frame';
import type { ItemChange } from './items';
import { bendAround, bendBeside, holdOn, lineThrough, pointsOf, strokeThrough, type Side } from './path';
import { Problem } from './problem';

/** Changes items that are on the board, the way somebody would by hand. */

const PLACE = ['id', 'x', 'y', 'w', 'h', 'in'];
const OWN: Partial<Record<El['type'], string[]>> = { line: ['id', 'from', 'to', 'points', 'in', 'x', 'y'], pen: [...PLACE, 'points'] };

export function need(editor: Editor, id: string): El {
  const el = getEl(editor.getState(), id);
  if (!el) throw new Problem(`There is no item "${id}" on this board. Read the board again for the ids; somebody may have deleted it.`);
  return el;
}

/** The board does not guard locked items by itself, because a person sees the lock. */
export function mayChange(el: El) {
  if (el.locked) throw new Problem(`The item "${el.id}" is locked. If the person wants it changed, unlock it first: freedraw_arrange_items with the action "unlock".`);
}

/**
 * Every place is meant as it will be in the end, whatever the order of the
 * changes. So sizes come first, then everything moves in one step, then the
 * arrows are led between the new places. Returns the ids, and what came out
 * differently than it was asked for.
 */
export function changeItems(editor: Editor, changes: ItemChange[]): { ids: string[]; notes: string[] } {
  const typeOf = ({ id }: ItemChange) => need(editor, id).type;
  editor.getState().begin();
  for (const change of changes) {
    const el = need(editor, change.id);
    checkFields(change, el, OWN[el.type] ?? PLACE);
    if (change.locked !== false) mayChange(el);
    say(editor, el, change);
    if (el.type === 'pen' && change.points) redraw(editor, change);
    resize(editor, change);
  }
  const arrows = changes.filter((change) => typeOf(change) === 'line');
  const others = changes.filter((change) => typeOf(change) !== 'line');
  shift(editor, others.flatMap((change) => distance(editor, change)));
  for (const change of arrows) {
    route(editor, need(editor, change.id) as LineEl, change);
    shift(editor, distance(editor, change));
  }
  // Only now: what a larger frame takes in depends on where it stands in the end.
  for (const change of others) if (typeOf(change) === 'frame' && (change.w !== undefined || change.h !== undefined)) adopt(editor, change.id);
  // An arrow goes where its items are, unless something else was said about it.
  for (const { id, in: frame } of [...others, ...arrows]) if (frame !== undefined) rehome(editor, id, frame);
  editor.getState().patch(changes.flatMap((change) => (change.locked ? [change.id] : [])), () => ({ locked: true }));
  editor.getState().end();
  return { ids: changes.map((c) => c.id), notes: changes.flatMap((change) => [...grown(need(editor, change.id), change), ...unseen(need(editor, change.id), change.id, change)]) };
}

function grown(el: El, { id, w, h }: ItemChange): string[] {
  const more = (is: number, asked: number | undefined, what: string) =>
    asked !== undefined && is > asked + 1 ? [`"${id}" is ${Math.round(is)} ${what}, not ${asked}, because its text needs the room.`] : [];
  return el.type === 'line' ? [] : [...more(el.w, w, 'wide'), ...more(el.h, h, 'high')];
}

/** The status paints over the colours of an item. Nobody would see those, and an app would never know. */
export function unseen(el: El, name: string, { fill, color }: Pick<ItemChange, 'fill' | 'color'>): string[] {
  const look = painted(el);
  const lost = [fill !== undefined && look && 'fill', color !== undefined && look?.stroke && 'color'].filter(Boolean);
  return lost.length ? [`The ${lost.join(' and ')} of "${name}" cannot be seen, because the status "${(el as ShapeEl).status}" gives an item its own colours. With "status": null yours are shown.`] : [];
}

/** What is said to be locked gets its lock at the very end, or it could not be moved any more. */
function say(editor: Editor, el: El, change: ItemChange) {
  const s = editor.getState();
  s.put([withContent(el, { ...change, locked: change.locked ? undefined : change.locked }, s.viewLang)]);
}

/** Points are places on the board, so a stroke that was turned starts again without that. */
function redraw(editor: Editor, { id, points, angle }: ItemChange) {
  if (!points || points.length < 2) throw new Problem('A pen stroke needs two points or more.');
  const s = editor.getState();
  s.put(rehomed(s, [{ ...need(editor, id), ...strokeThrough(points), ...(angle === undefined && { angle: 0 }) } as El]));
}

/** Connects an arrow to other items, or leads it another way. */
function route(editor: Editor, line: LineEl, { from, to, from_side, to_side, points }: ItemChange) {
  if ([from, to, from_side, to_side, points].every((given) => given === undefined)) return;
  const s = editor.getState();
  const resolve = resolver(s);
  const end = (name: string | null | undefined, side: Side | undefined, old: Binding | null, which: string): Binding | null => {
    if (name === null) return null;
    const target = name ?? old?.id;
    if (target === undefined) {
      if (side) throw new Problem(`"${which}_side" needs "${which}", because this end of the arrow holds on to nothing.`);
      return null;
    }
    if (target === old?.id && !side) return old;
    if (need(editor, target).type === 'line') throw new Problem('An arrow cannot start or end at another arrow.');
    return holdOn(target, side ?? 'middle', s.viewLang);
  };
  const [start, stop] = [end(from, from_side, line.start, 'from'), end(to, to_side, line.end, 'to')];
  if (start && stop && start.id === stop.id && line.start?.id !== line.end?.id) throw new Problem('An arrow cannot start and end at the same item.');
  // An end that is let go stays where it was drawn.
  const gone = new Set([line.start && !start ? line.start.id : null, line.end && !stop ? line.end.id : null]);
  const still = line.start?.id !== start?.id || line.end?.id !== stop?.id ? bakeLine(line, resolve, (one) => gone.has(one)) : line;
  const drawn = pointsOf(still);
  const at = (hold: Binding | null, free: Pt) => (hold ? center(elBox(need(editor, hold.id), resolve)) : free);
  const ends = [at(start, drawn[0]), at(stop, drawn[drawn.length - 1])];
  // The old bends led around other things than those that are in the way now.
  const elsewhere = (!!start && start.id !== line.start?.id) || (!!stop && stop.id !== line.end?.id);
  let way = elsewhere ? ends : [ends[0], ...drawn.slice(1, -1), ends[1]];
  if (points?.length) way = [...(start ? [ends[0]] : []), ...points.map(([x, y]) => ({ x, y })), ...(stop ? [ends[1]] : [])];
  else if (points !== undefined) way = ends;
  if (way.length < 2) throw new Problem('An arrow needs two points, or an item at one of its ends.');
  const next: LineEl = { ...still, ...lineThrough(way), start, end: stop, bend: points !== undefined || elsewhere ? 0 : still.bend };
  // Without this it would hide an arrow that connects the same two items.
  if (elsewhere && way.length === 2) next.bend = bendBeside(next, els(s).filter((el) => el.type === 'line' && el.id !== line.id) as LineEl[]);
  if (start && stop && points === undefined) {
    const bend = bendAround(next, elBox(need(editor, start.id), resolve), elBox(need(editor, stop.id), resolve));
    if (bend && Math.sign(next.bend) !== Math.sign(bend)) next.bend = bend;
  }
  s.put(rehomed(s, [next]));
}

function resize(editor: Editor, { id, w, h }: ItemChange) {
  if (w === undefined && h === undefined) return;
  const s = editor.getState();
  const el = need(editor, id);
  /** The corner that is seen at the top left stays where it was, also when the item is turned. */
  const put = (next: El) => {
    const [was, is] = [elBox(el), elBox({ ...next, x: el.x, y: el.y } as El)];
    s.put([{ ...next, x: el.x + was.x - is.x, y: el.y + was.y - is.y } as El]);
  };
  if (el.type === 'pen') {
    const [kx, ky] = [(w ?? el.w) / Math.max(el.w, 1), (h ?? el.h) / Math.max(el.h, 1)];
    return put({ ...el, w: w ?? el.w, h: h ?? el.h, pts: el.pts.map((v, i) => (i % 3 === 0 ? v * kx : i % 3 === 1 ? v * ky : v)) });
  }
  if (el.type === 'image') {
    // One side is enough: the picture keeps its shape.
    const k = w !== undefined ? w / el.w : h! / el.h;
    return put({ ...el, w: w ?? el.w * k, h: h ?? el.h * k });
  }
  const wide = w ?? el.w;
  const least = smallest(el, wide);
  const next = { ...el, w: Math.max(wide, least.w) } as El;
  if (next.type === 'text' && w !== undefined) next.autoWidth = false;
  if (next.type === 'table') {
    next.cols = next.cols.map((c) => (c * next.w) / el.w);
    if (h !== undefined) next.rows = next.rows.map((r) => (r * h) / el.h);
  }
  const fit = withContent(next, {}, s.viewLang, h ?? el.h);
  if (fit.type === 'frame' || fit.type === 'legend') fit.h = h ?? el.h;
  if (fit.type === 'table') fit.h = fit.rows.reduce((sum, row) => sum + row, 0);
  put(fit);
}

function adopt(editor: Editor, id: string) {
  const s = editor.getState();
  s.put(frameMembers(s, need(editor, id) as FrameEl));
}

/** How far an item has to go to get to its new place. */
function distance(editor: Editor, { id, x, y }: ItemChange): Shift[] {
  if (x === undefined && y === undefined) return [];
  const el = need(editor, id);
  if (el.type === 'line' && (el.start || el.end)) {
    throw new Problem(`The arrow "${id}" hangs on ${el.start && el.end ? 'two items. Move those' : 'an item. Move that'}, or change the "from", "to" or "points" of the arrow.`);
  }
  const box = elBox(el, resolver(editor.getState()));
  return [{ id, dx: (x ?? box.x) - box.x, dy: (y ?? box.y) - box.y }];
}

export interface Shift {
  id: string;
  dx: number;
  dy: number;
}

/** Moves items together with what is in them, all in one step: one after the other, a slide would leave its content to the one it crosses. */
export function shift(editor: Editor, moves: Shift[]) {
  const s = editor.getState();
  const named = new Map(moves.map((one) => [one.id, one]));
  /** Something in a frame in a frame goes with the closest of those that were named, or its own way. */
  const closest = (id: string) => [id, ...homesOf(getEl(s, id)!, resolver(s))].flatMap((one) => named.get(one) ?? [])[0];
  const by = new Map<string, Shift>();
  for (const one of moves) for (const id of movingSet(s, [one.id])) by.set(id, closest(id) ?? one);
  if (![...by.values()].some(({ dx, dy }) => dx || dy)) return;
  const moved = [...by].map(([id, { dx, dy }]) => {
    const el = getEl(s, id)!;
    return { ...el, x: el.x + dx, y: el.y + dy };
  });
  s.put(rehomed(s, [...moved, ...els(s).flatMap((el) => (el.type === 'line' && !by.has(el.id) && !el.locked ? bentAlong(el, by) : []))]));
}

/** The bends of an arrow go along with what it connects, each as far as it is close to that end. */
function bentAlong(line: LineEl, by: Map<string, Shift>): LineEl[] {
  const [a, b] = [line.start && by.get(line.start.id), line.end && by.get(line.end.id)];
  if (line.pts.length <= 4 || (!a && !b)) return [];
  const last = line.pts.length / 2 - 1;
  const mix = (start = 0, end = 0, t: number) => start + (end - start) * t;
  const way = pointsOf(line).map((p, i) => ({ x: p.x + mix(a?.dx, b?.dx, i / last), y: p.y + mix(a?.dy, b?.dy, i / last) }));
  return [{ ...line, ...lineThrough(way) }];
}

function rehome(editor: Editor, id: string, frame: string | null) {
  if (frame !== null) {
    const home = need(editor, frame);
    if (home.type !== 'frame') throw new Problem(`"${frame}" is not a frame.`);
    const seen = new Set([id]);
    for (let el: El | undefined = home; el; el = el.frame ? getEl(editor.getState(), el.frame) : undefined) {
      if (seen.has(el.id)) throw new Problem('A frame cannot lie inside itself.');
      seen.add(el.id);
    }
    const s = editor.getState();
    mustLieIn(id, center(elBox(need(editor, id), resolver(s))), frame, elBox(home));
  }
  editor.getState().patch([id], () => ({ frame }));
  const now = editor.getState();
  now.put(linesAfter(now, [id]));
}

/** Deletes items together with the arrows that ran only between them. `loose`: arrows that lost one of their ends. */
export function removeItems(editor: Editor, items: string[], contents: boolean): { deleted: number; loose: string[] } {
  const s = editor.getState();
  const all = els(s);
  for (const id of items) need(editor, id);
  const gone = contents ? withContents(s, items) : new Set(items);
  for (const id of gone) mayChange(need(editor, id));
  const cut = all.filter((el): el is LineEl => el.type === 'line' && !gone.has(el.id) && [el.start, el.end].some((end) => end && gone.has(end.id)));
  const useless = cut.filter((el) => !el.locked && el.start && el.end && gone.has(el.start.id) && gone.has(el.end.id));
  for (const el of useless) gone.add(el.id);
  s.remove([...gone]);
  return { deleted: gone.size, loose: cut.filter((el) => !gone.has(el.id)).map((el) => el.id) };
}
