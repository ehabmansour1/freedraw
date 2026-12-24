import { z } from 'zod';
import { resolver } from '@/editor/actions/units';
import { els, type Editor, type EditorState } from '@/editor/store';
import { resolveLine } from '@/engine/connect';
import { boxContains, boxHit, crossing, elBox, growBox, pointsBox } from '@/engine/geometry';
import type { Box, El, Pt } from '@/engine/types';
import { boxOf, label, typeName } from './outline';
import { boardLink } from './toolbox';

/** What an app is told about the items it drew or changed. */

export const placed = z.object({
  ref: z.string().optional(), id: z.string(), type: z.string(), box: z.array(z.number()), text: z.string().optional(), copy_of: z.string().optional(),
});
type Placed = z.infer<typeof placed>;

export const changed = z.object({
  items: z.array(placed),
  total: z.number().optional().describe('How many items there are, when not all of them are listed'),
  ids_of_refs: z.record(z.string(), z.string()).optional().describe('The ids of the refs that are not listed'),
  overlaps: z.array(z.string()).optional().describe('Pairs that lie on each other'),
  crossings: z.array(z.string()).optional().describe('Arrows that run over other items'),
  notes: z.array(z.string()).optional(),
  link: z.string(),
});

export interface Touched {
  el: El;
  ref?: string;
  copy_of?: string;
}

/** Some 8,000 tokens. */
const MAX_LENGTH = 24_000;
const MOST = 12;

/** Things that lie on each other by accident are the most common mistake of somebody who cannot see the board. */
export function overlaps(s: EditorState, ids: Set<string>): string[] {
  const all = els(s).map((el) => ({ el, box: growBox(elBox(el), -4) }));
  const things = pairsIn(all.filter(({ el }) => solid(el)), ids, () => true);
  // A frame may lie in another one, but not across its edge.
  const holds = (a: Box, b: Box) => boxContains(a, b) && a.w * a.h > b.w * b.h;
  const frames = pairsIn(all.filter(({ el }) => el.type === 'frame'), ids, (a, b) => !holds(a, b) && !holds(b, a));
  return [...frames, ...things].slice(0, MOST);
}

function pairsIn(boxes: { el: El; box: Box }[], ids: Set<string>, counts: (a: Box, b: Box) => boolean): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const a of boxes) {
    if (!ids.has(a.el.id)) continue;
    seen.add(a.el.id);
    for (const b of boxes) {
      if (a === b || seen.has(b.el.id) || !boxHit(a.box, b.box) || !counts(a.box, b.box)) continue;
      out.push(`${typeName(a.el)} ${a.el.id} and ${typeName(b.el)} ${b.el.id}`);
      if (out.length >= MOST) return out;
    }
  }
  return out;
}

const solid = (el: El) => el.type !== 'line' && el.type !== 'frame' && el.type !== 'pen';

/** Arrows take the shortest way, also when something stands on it. */
export function crossings(s: EditorState, ids: Set<string>): string[] {
  const resolve = resolver(s);
  const all = els(s);
  const things = all.filter(solid).map((el) => ({ el, box: growBox(elBox(el), -6) }));
  const out: string[] = [];
  for (const line of all) {
    if (line.type !== 'line') continue;
    const ends = [line.start, line.end].flatMap((end) => resolve(end?.id ?? '') ?? []);
    if (!ids.has(line.id) && !ends.some((el) => ids.has(el.id))) continue;
    const { points } = resolveLine(line, resolve);
    const over = things.find(({ el, box }) => !ends.some((end) => end.id === el.id || boxContains(box, elBox(end))) && runsThrough(points, box));
    if (over) out.push(`arrow ${line.id} runs over ${typeName(over.el)} ${over.el.id}`);
    if (out.length >= MOST) break;
  }
  return out;
}

function runsThrough(points: Pt[], box: Box): boolean {
  const corners = [{ x: box.x, y: box.y }, { x: box.x + box.w, y: box.y }, { x: box.x + box.w, y: box.y + box.h }, { x: box.x, y: box.y + box.h }];
  return points.slice(1).some((b, i) => {
    const a = points[i];
    if (!boxHit(pointsBox([a, b]), box)) return false;
    return boxHit(box, a) || corners.some((c, k) => crossing(a, b, c, corners[(k + 1) % 4]) !== null);
  });
}

/** The items with their places. `check`: they may lie on something now, and so may those in `also`. */
export function answer(editor: Editor, board: string, made: Touched[], { check = false, also = [], notes = [] }: { check?: boolean; also?: string[]; notes?: string[] } = {}): { data: z.input<typeof changed> } {
  const s = editor.getState();
  const resolve = resolver(s);
  const describe = (words: boolean) => made.map(({ el, ref, copy_of }): Placed => {
    const text = words && label(el, s.viewLang);
    return { ...(ref && { ref }), id: el.id, type: typeName(el), box: boxOf(elBox(el, resolve)), ...(text && { text }), ...(copy_of && { copy_of }) };
  });
  // Ids matter more than words, so of a long list the words go first.
  let items = describe(true);
  if (JSON.stringify(items).length > MAX_LENGTH) items = describe(false);
  let room = MAX_LENGTH;
  const fits = items.findIndex((item) => (room -= JSON.stringify(item).length + 1) < 0);
  const ids = new Set(check ? [...made.map(({ el }) => el.id), ...also] : []);
  const [on, over] = [overlaps(s, ids), crossings(s, ids)];
  const rest = fits < 0 ? [] : items.slice(fits);
  // The board does not remember a ref, so this answer is the only place where its id can be found.
  const refs = Object.fromEntries(rest.flatMap(({ ref, id }) => (ref ? [[ref, id]] : [])));
  const said = [...notes, ...(rest.length ? ['The list is cut. freedraw_read_board gives the rest.'] : [])];
  return {
    data: {
      items: rest.length ? items.slice(0, fits) : items,
      ...(rest.length && { total: items.length }), ...(Object.keys(refs).length && { ids_of_refs: refs }),
      ...(on.length && { overlaps: on }), ...(over.length && { crossings: over }), ...(said.length && { notes: said }), link: boardLink(board),
    },
  };
}

export const touched = (editor: Editor, ids: Iterable<string>): Touched[] => {
  const { base } = editor.getState();
  return [...new Set(ids)].flatMap((id) => (base[id] && !base[id].deleted ? [{ el: base[id] }] : []));
};
