import type { Resolve } from '@/engine/connect';
import { boundsOf, center, elBox, boxContains } from '@/engine/geometry';
import type { Box, El, FrameEl, LineEl } from '@/engine/types';
import { els, getEl, type EditorState } from '../store';

/**
 * What belongs together when the board is changed: groups act as one, frames
 * bring their content, and lines follow the shapes they are attached to.
 */

export const resolver = (s: EditorState): Resolve => (id) => getEl(s, id);

export interface Unit {
  els: El[];
  box: Box;
}

/** Group ids whose members are all in `list`. A group somebody works inside of does not count. */
export function wholeGroups(s: EditorState, list: El[]): Set<string> {
  const count = (from: El[]) => {
    const n = new Map<string, number>();
    for (const el of from) for (const g of el.groups) n.set(g, (n.get(g) ?? 0) + 1);
    return n;
  };
  const all = count(els(s));
  return new Set([...count(list)].flatMap(([id, n]) => (all.get(id) === n ? [id] : [])));
}

/** Outermost group of the element that is completely selected, or null. */
export const outermost = (el: El, whole: ReadonlySet<string>) => el.groups.findLast((g) => whole.has(g)) ?? null;

/** The things a list of elements consists of: whole groups, and single elements. */
export function unitsOf(s: EditorState, list: El[], resolve = resolver(s)): Unit[] {
  const whole = wholeGroups(s, list);
  const units = new Map<string, El[]>();
  for (const el of list) {
    const key = outermost(el, whole) ?? el.id;
    const unit = units.get(key);
    if (unit) unit.push(el);
    else units.set(key, [el]);
  }
  return [...units.values()].map((list) => ({ els: list, box: boundsOf(list, resolve)! }));
}

/** Middle points of a line, which do not follow the shapes at its ends by themselves. */
const hasMiddle = (line: LineEl) => line.pts.length > 4;

const attached = (line: LineEl, resolve: Resolve) => !!line.start && !!line.end && !!resolve(line.start.id) && !!resolve(line.end.id);

/**
 * Ids that really move when `ids` are moved: without locked elements, with the
 * content of frames, and with the bent lines between two things that move.
 */
export function movingSet(s: EditorState, ids: Iterable<string>): Set<string> {
  const out = new Set<string>();
  for (const id of ids) {
    const el = getEl(s, id);
    if (el && !el.locked) out.add(id);
  }
  for (const el of els(s)) if (el.frame && out.has(el.frame) && !el.locked) out.add(el.id);
  for (const el of els(s)) {
    if (el.type === 'line' && !el.locked && hasMiddle(el) && el.start && el.end && out.has(el.start.id) && out.has(el.end.id)) out.add(el.id);
  }
  return out;
}

/** A line that hangs between two shapes has no place of its own, so moving it changes nothing. */
export const hangs = (el: El, resolve: Resolve) => el.type === 'line' && !hasMiddle(el) && attached(el, resolve);

/** Moves elements as they were before a gesture. Lines between two shapes are left out. */
export const moveAll = (list: El[], dx: number, dy: number, resolve: Resolve): El[] =>
  list.flatMap((el) => (hangs(el, resolve) ? [] : [{ ...el, x: el.x + dx, y: el.y + dy }]));

/* ------------------------------------------------------------------ frames */

const framesOf = (s: EditorState) => els(s).filter((el): el is FrameEl => el.type === 'frame');

/** The frame something lies in: the topmost one around its middle. */
export const frameAt = (s: EditorState, box: Box): FrameEl | null => framesOf(s).findLast((f) => boxContains(f, center(box))) ?? null;

/**
 * Puts elements that have just been moved, drawn or resized into the frame they
 * lie in now, or takes them out. Groups go in and out as one, and lines between
 * two shapes go where their shapes go. Returns the list with those changes.
 */
export function rehomed(s: EditorState, moved: El[]): El[] {
  const now = new Map(moved.map((el) => [el.id, el]));
  const at: Resolve = (id) => now.get(id) ?? getEl(s, id);
  // Copies are not on the board yet, so their frames are only in the list.
  const frames = [...framesOf(s).filter((f) => !now.has(f.id)), ...moved.filter((el) => el.type === 'frame')].sort((a, b) => (a.z < b.z ? -1 : 1));
  if (!frames.length && moved.every((el) => !el.frame)) return moved;
  const place = (el: El, frame: string | null) => {
    if (el.frame !== frame) now.set(el.id, { ...el, frame });
  };
  for (const unit of unitsOf(s, moved.filter((el) => el.type !== 'frame'), at)) {
    const c = center(unit.box);
    const home = frames.findLast((f) => boxContains(f, c))?.id ?? null;
    for (const el of unit.els) place(el, home);
  }
  for (const line of els(s)) {
    if (line.type !== 'line' || !line.start || !line.end || !(now.has(line.start.id) || now.has(line.end.id))) continue;
    const [a, b] = [at(line.start.id), at(line.end.id)];
    if (a && b) place(now.get(line.id) ?? line, a.frame === b.frame ? a.frame : null);
  }
  return [...now.values()];
}

/** Free elements that lie completely inside a new or resized frame, and members that left it. */
export function frameMembers(s: EditorState, frame: FrameEl): El[] {
  const resolve = resolver(s);
  return els(s).flatMap((el): El[] => {
    if (el.id === frame.id || el.type === 'frame') return [];
    const box = elBox(el, resolve);
    if (el.frame === frame.id) return boxContains(frame, center(box)) ? [] : [{ ...el, frame: null }];
    return !el.frame && boxContains(frame, box) ? [{ ...el, frame: frame.id }] : [];
  });
}
