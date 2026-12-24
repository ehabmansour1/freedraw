import type { Resolve } from '@/engine/connect';
import { boundsOf, center, elBox, boxContains } from '@/engine/geometry';
import type { Box, El, FrameEl, LineEl, Pt } from '@/engine/types';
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

/** `ids` with everything that lies in the frames among them, also in frames inside those. */
export function withContents(s: EditorState, ids: Iterable<string>): Set<string> {
  const out = new Set(ids);
  const all = els(s);
  // A frame may lie above what is in it, so going over the board once is not enough.
  for (let before = 0; before !== out.size; ) {
    before = out.size;
    for (const el of all) if (el.frame && out.has(el.frame)) out.add(el.id);
  }
  return out;
}

/**
 * Ids that really move when `ids` are moved: without those that are locked, with
 * the content of frames, and with the bent lines between two things that move. A
 * lock holds something at its place in a frame, so it goes along with the frame.
 * With `locked`, a lock on one of `ids` does not matter either.
 */
export function movingSet(s: EditorState, ids: Iterable<string>, { locked = false } = {}): Set<string> {
  const free = (el: El | undefined) => !!el && (locked || !el.locked);
  const out = withContents(s, [...ids].filter((id) => free(getEl(s, id))));
  for (const el of els(s)) {
    if (el.type === 'line' && free(el) && hasMiddle(el) && el.start && el.end && out.has(el.start.id) && out.has(el.end.id)) out.add(el.id);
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

/** Ids of the frames that an element belongs to, from the inside out. */
export function homesOf(el: El, resolve: Resolve): string[] {
  const out: string[] = [];
  for (let id = el.frame; id && !out.includes(id); id = resolve(id)?.frame ?? null) out.push(id);
  return out;
}

/** The innermost frame that all of them belong to. That is where a line between two of them belongs, too. */
export function sharedHome([first, ...others]: El[], resolve: Resolve): string | null {
  const rest = others.map((el) => homesOf(el, resolve));
  return (first && homesOf(first, resolve).find((id) => rest.every((homes) => homes.includes(id)))) ?? null;
}

/** The topmost of `frames` around a point, but never one that another of them lies in. */
function frameAround(frames: FrameEl[], at: Pt, resolve: Resolve): FrameEl | null {
  const around = frames.filter((f) => boxContains(f, at));
  const outer = new Set(around.flatMap((f) => homesOf(f, resolve)));
  return around.findLast((f) => !outer.has(f.id)) ?? around.at(-1) ?? null;
}

/** The frame something lies in. */
export const frameAt = (s: EditorState, box: Box): FrameEl | null => frameAround(framesOf(s), center(box), resolver(s));

/** Lines between two shapes go where their shapes go. `now` holds what is changing, and gets those lines. */
function bringLines(s: EditorState, now: Map<string, El>) {
  const at: Resolve = (id) => now.get(id) ?? getEl(s, id);
  // What lies in a frame changes its place in the board with the frame.
  const changes = (el: El) => now.has(el.id) || homesOf(el, at).some((id) => now.has(id));
  for (const line of [...now.values(), ...els(s).filter((el) => !now.has(el.id))]) {
    if (line.type !== 'line' || !line.start || !line.end) continue;
    const [a, b] = [at(line.start.id), at(line.end.id)];
    if (!a || !b || !(now.has(line.id) || changes(a) || changes(b))) continue;
    const frame = sharedHome([a, b], at);
    if (frame !== line.frame) now.set(line.id, { ...line, frame });
  }
}

/** The lines that belong to another frame since these shapes and frames were put into one, or taken out. */
export function linesAfter(s: EditorState, ids: Iterable<string>): El[] {
  const shapes = new Map([...ids].flatMap((id) => getEl(s, id) ?? []).filter((el) => el.type !== 'line').map((el) => [el.id, el]));
  const now = new Map<string, El>(shapes);
  bringLines(s, now);
  return [...now.values()].filter((el) => shapes.get(el.id) !== el);
}

/**
 * Puts elements that have just been moved, drawn or resized into the frame they
 * lie in now, or takes them out. What moved together with its frame stays in it,
 * even where another one lies on top. Groups go in and out as one, lines between
 * two shapes go where their shapes go, and a frame that lies in another one stays
 * in it until it is taken out. Returns the list with those changes.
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
  for (const el of moved) {
    const old = el.type === 'frame' && el.frame ? at(el.frame) : undefined;
    if (el.type !== 'frame' || !el.frame || (old && boxContains(old, center(el)))) continue;
    const others = frames.filter((f) => f.id !== el.id && boxContains(f, el) && !homesOf(f, at).includes(el.id));
    place(el, frameAround(others, center(el), at)?.id ?? null);
  }
  for (const unit of unitsOf(s, moved.filter((el) => el.type !== 'frame'), at)) {
    const c = center(unit.box);
    const own = now.get(unit.els[0].frame ?? '');
    if (own && boxContains(own, c) && unit.els.every((el) => el.frame === own.id)) continue;
    const home = frameAround(frames, c, at)?.id ?? null;
    for (const el of unit.els) place(el, home);
  }
  bringLines(s, now);
  return [...now.values()];
}

/**
 * What changes when a frame is new or has another size: what lies completely
 * inside it comes in, unless it belongs to a frame elsewhere, and what has left
 * it belongs to the next frame around, such as the slide that both lie on.
 */
export function frameMembers(s: EditorState, frame: FrameEl): El[] {
  const resolve: Resolve = (id) => (id === frame.id ? frame : getEl(s, id));
  const outer = homesOf(frame, resolve).filter((id) => id !== frame.id);
  const now = new Map<string, El>([[frame.id, frame]]);
  for (const el of els(s)) {
    if (el.id === frame.id || (el.type === 'line' && attached(el, resolve))) continue;
    const box = elBox(el, resolve);
    if (el.frame === frame.id) {
      if (boxContains(frame, center(box))) continue;
      now.set(el.id, { ...el, frame: outer.find((id) => boxContains(resolve(id)!, center(box))) ?? null });
    } else if (el.type !== 'frame' && (!el.frame || outer.includes(el.frame)) && boxContains(frame, box)) now.set(el.id, { ...el, frame: frame.id });
  }
  bringLines(s, now);
  now.delete(frame.id);
  return [...now.values()];
}
