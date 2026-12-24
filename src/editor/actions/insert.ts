import { bakeLine, type Resolve } from '@/engine/connect';
import { boundsOf, center } from '@/engine/geometry';
import { mirrorEl } from '@/engine/mirror';
import { statusesOn } from '@/engine/render/board';
import type { El, Pt, Scene, StatusKey } from '@/engine/types';
import { els, newId, type Editor, type EditorActions, type EditorState } from '../store';
import { firstLook } from './camera';
import { movingSet, rehomed, resolver, wholeGroups } from './units';

/** Putting ready-made elements on the board: copies, templates, pasted and imported drawings. */

const all = () => true;

/**
 * Copies with ids of their own. Lines stay attached to shapes that are copied
 * too; an end that pointed at anything else is fixed where it is. `whole` tells
 * which groups are copied as groups: a member copied alone stays in its group.
 */
function cloneEls(list: El[], resolve: Resolve, whole: (group: string) => boolean = all): Map<string, El> {
  const ids = new Map(list.map((el) => [el.id, newId()]));
  const groups = new Map<string, string>();
  const groupOf = (g: string) => {
    if (!whole(g)) return g;
    if (!groups.has(g)) groups.set(g, newId());
    return groups.get(g)!;
  };
  const binding = <B extends { id: string }>(b: B | null) => (b && ids.has(b.id) ? { ...b, id: ids.get(b.id)! } : null);
  return new Map(list.map((el) => {
    let copy = el;
    if (copy.type === 'line') {
      const line = bakeLine(copy, resolve, (id) => !ids.has(id));
      copy = { ...line, start: binding(line.start), end: binding(line.end) };
    }
    const frame = el.frame && (ids.get(el.frame) ?? el.frame);
    return [el.id, { ...copy, id: ids.get(el.id)!, groups: el.groups.map(groupOf), frame, version: 0, nonce: 0, locked: false }];
  }));
}

const viewCenter = (s: EditorState): Pt => ({ x: s.camera.x + s.viewport.w / 2 / s.camera.z, y: s.camera.y + s.viewport.h / 2 / s.camera.z });

/** Stacks new elements above everything, in their own order, and selects them. */
function add(editor: Editor, list: El[]) {
  if (!list.length) return;
  const s = editor.getState();
  const keys = list.length === 1 ? s.topZ() : s.topZ(list.length);
  s.put(rehomed(s, list.map((el, i) => ({ ...el, z: keys[i] }))));
  if (s.tool !== 'select') s.setTool('select');
  s.select(list.map((el) => el.id));
}

/**
 * Inserts copies of elements, given as the board is seen now, around a point:
 * by default the middle of the screen.
 */
export function insertEls(editor: Editor, list: El[], at?: Pt) {
  const s = editor.getState();
  const byId = new Map(list.map((el) => [el.id, el]));
  const resolve: Resolve = (id) => byId.get(id);
  const own = new Map([...cloneEls(list, resolve).values()].map((el) => [el.id, el]));
  // A frame that is not part of the list belongs to another board.
  const copies = [...own.values()].map((el) => (el.frame && !own.has(el.frame) ? { ...el, frame: null } : el));
  const box = boundsOf(copies, (id) => own.get(id));
  if (!box) return;
  const c = center(box);
  const to = at ?? viewCenter(s);
  add(editor, copies.map((el) => ({ ...el, x: el.x + to.x - c.x, y: el.y + to.y - c.y })));
}

/** Inserts a whole board. It is mirrored when it was drawn in the other language than the one seen now. */
export function insertScene(editor: Editor, scene: Scene, at?: Pt) {
  const s = editor.getState();
  const empty = !els(s).length;
  const list = scene.elements.filter((el) => !el.deleted);
  if (!list.length) return;
  for (const file of Object.values(scene.files)) if (!s.files[file.id]) s.addFile(file);
  // Names that a drawing gives to its statuses must not rename what is on a board already.
  const [there, own] = [statusesOn(els(s)), statusesOn(list)];
  const fresh = Object.entries(scene.settings.statusNames).filter(([key]) => {
    const status = key as StatusKey;
    return !s.settings.statusNames[status] && (empty || (own.has(status) && !there.has(status)));
  });
  if (fresh.length) s.setSettings({ statusNames: { ...s.settings.statusNames, ...Object.fromEntries(fresh) } });
  insertEls(editor, scene.settings.baseLang === s.viewLang ? list : list.map(mirrorEl), at);
  if (empty) firstLook(editor, 1);
}

/** How far a copy lies from what it was made of, or from the copy before it. */
export const STEP = 24;

/** Copies of `ids` moved by (dx, dy), by the id of their original. Writes nothing. */
export function copiesOf(s: EditorState & EditorActions, ids: string[], by: Pt): Map<string, El> {
  // What moves together is copied together: a frame comes with its content.
  const wanted = movingSet(s, ids, { locked: true });
  const list = els(s).filter((el) => wanted.has(el.id));
  const whole = wholeGroups(s, list);
  const copies = cloneEls(list, resolver(s), (g) => whole.has(g));
  const keys = list.length === 1 ? s.topZ() : list.length ? s.topZ(list.length) : [];
  let i = 0;
  for (const [id, el] of copies) copies.set(id, { ...el, x: el.x + by.x, y: el.y + by.y, z: keys[i++] });
  return copies;
}

/** Copies the selection next to itself, in the direction of reading. */
export function duplicate(editor: Editor, by?: Pt) {
  const s = editor.getState();
  const copies = copiesOf(s, s.selection, by ?? { x: s.viewLang === 'ar' ? -STEP : STEP, y: STEP });
  if (!copies.size) return;
  s.put(rehomed(s, [...copies.values()]));
  s.select(s.selection.flatMap((id) => copies.get(id)?.id ?? []));
}
