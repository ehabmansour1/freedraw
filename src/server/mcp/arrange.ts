import { align, distribute, expandGroups, group, tidy, ungroup, wrapInFrame, type AlignTo } from '@/editor/actions/arrange';
import { copiesOf } from '@/editor/actions/insert';
import { rehomed, resolver } from '@/editor/actions/units';
import { els, getEl, type Editor } from '@/editor/store';
import { boundsOf, boxContains, boxHit, center, elBox } from '@/engine/geometry';
import type { Box, El } from '@/engine/types';
import { readingOrder } from '@/export/pdf';
import { mayChange, need, shift } from './edit';
import { around, besideItem, GAP, inRows } from './flow';
import { Problem } from './problem';
import { newWords, type Words } from './words';

/** The commands of the app that work on a selection. */

export const ACTIONS = [
  'move', 'align_start', 'align_center', 'align_end', 'align_top', 'align_middle', 'align_bottom', 'spread_across', 'spread_down', 'tidy', 'in_order',
  'group', 'ungroup', 'lock', 'unlock', 'to_front', 'to_back', 'forward', 'backward', 'duplicate', 'frame',
] as const;
export type Action = (typeof ACTIONS)[number];

/** Fewer items than this leave nothing to do. */
const LEAST: Partial<Record<Action, number>> = {
  align_start: 2, align_center: 2, align_end: 2, align_top: 2, align_middle: 2, align_bottom: 2, spread_across: 3, spread_down: 3, tidy: 2, in_order: 2, group: 2,
};

const ORDER = { to_front: 'front', to_back: 'back', forward: 'forward', backward: 'backward' } as const;

/** Puts the items where they are read in the order they were named. Slides are shown in this order. */
function inOrder(editor: Editor, list: El[]) {
  const s = editor.getState();
  if (list.some((el) => el.type === 'line')) throw new Problem('Arrows cannot be put in order. They follow what they connect.');
  const things = new Map(list.map((el) => {
    const ids = expandGroups(editor, [el.id]);
    return [[...ids].sort().join(), { ids, box: boundsOf(ids.map((id) => getEl(s, id)!), resolver(s))! }];
  }));
  const boxes = [...things.values()].map(({ box }) => box);
  const rtl = s.viewLang === 'ar';
  // They trade places, if that leaves none on top of another. Otherwise they get new rows, starting at the same corner.
  const seats = readingOrder(boxes, s.viewLang);
  const traded = boxes.map((box, i): Box => ({ ...box, x: rtl ? seats[i].x + seats[i].w - box.w : seats[i].x, y: seats[i].y }));
  const fits = readingOrder(traded, s.viewLang).every((box, i) => box === traded[i]) && !traded.some((a, i) => traded.slice(i + 1).some((b) => boxHit(a, b)));
  const all = around(boxes)!;
  const places = fits ? traded : inRows(boxes, { x: rtl ? all.x + all.w : all.x, y: all.y }, s.viewLang, all.w + GAP.x * (boxes.length - 1));
  shift(editor, [...things.values()].flatMap(({ ids, box }, i) => ids.map((id) => ({ id, dx: places[i].x - box.x, dy: places[i].y - box.y }))));
}

/** Copies beside the originals, or as far away as it was said. Returns the id of the original for every copy. */
function copy(editor: Editor, ids: string[], by: { dx: number; dy: number } | undefined): Map<string, string> {
  const s = editor.getState();
  const box = boundsOf(ids.map((id) => getEl(s, id)!), resolver(s))!;
  // What lies in the same frame would never find a free place, if the frame itself counted.
  const taken = els(s).filter((el) => el.type !== 'line' && !(el.type === 'frame' && boxContains(elBox(el), center(box)))).map((el) => elBox(el));
  const to = besideItem(box, box, 'next', undefined, s.viewLang, taken);
  const copies = copiesOf(s, ids, by ? { x: by.dx, y: by.dy } : { x: to.x - box.x, y: to.y - box.y });
  s.put(rehomed(s, [...copies.values()]));
  return new Map([...copies].map(([id, el]) => [el.id, id]));
}

export interface Arranged {
  /** What the answer is about. */
  ids: string[];
  /** For copies: the original of each. */
  copyOf?: Map<string, string>;
}

/** A group is always arranged as a whole, as it is by hand. */
export function arrange(editor: Editor, action: Action, given: string[], by: { dx: number; dy: number } | undefined, title: Words | undefined): Arranged {
  const named = [...new Set(given)].map((id) => need(editor, id));
  if (named.length < (LEAST[action] ?? 1)) throw new Problem(`"${action}" needs at least ${LEAST[action]} items.`);
  const ids = expandGroups(editor, named.map((el) => el.id));
  const chosen = ids.map((id) => need(editor, id));
  if (action !== 'lock' && action !== 'unlock' && action !== 'duplicate') chosen.forEach(mayChange);
  const s = editor.getState();
  const done = { ids };
  s.select(ids);
  if (action.startsWith('align_')) {
    align(editor, action.slice('align_'.length) as AlignTo);
    return done;
  }
  switch (action) {
    case 'move':
      if (!by) throw new Problem('"move" needs "by": {dx, dy}.');
      shift(editor, ids.map((id) => ({ id, ...by })));
      return done;
    case 'spread_across':
      distribute(editor, 'x');
      return done;
    case 'spread_down':
      distribute(editor, 'y');
      return done;
    case 'tidy':
      tidy(editor);
      return done;
    case 'in_order':
      inOrder(editor, named);
      return done;
    case 'group':
      group(editor);
      return done;
    case 'ungroup':
      ungroup(editor);
      return done;
    case 'lock':
    case 'unlock':
      s.patch(ids, () => ({ locked: action === 'lock' }));
      return done;
    case 'duplicate': {
      const copyOf = copy(editor, ids, by);
      return { ids: [...copyOf.keys()], copyOf };
    }
    case 'frame': {
      wrapInFrame(editor);
      const [frame] = editor.getState().selection;
      if (title !== undefined) editor.getState().patch([frame], () => ({ title: newWords(title, s.viewLang) }));
      return { ids: [frame] };
    }
    default:
      s.reorder(ids, ORDER[action as keyof typeof ORDER]);
      return done;
  }
}
